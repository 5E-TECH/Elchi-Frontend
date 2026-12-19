import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import {
    isNetworkFailure,
    markNetworkDown,
    NETWORK_ERROR_EVENT,
    NETWORK_RESTORED_EVENT,
    type NetworkDownKind,
    type NetworkErrorDetail,
    type NetworkRestoredDetail,
} from '../../../auth/networkError';
import { getBackendErrorMessage } from '../../../shared/lib/backendError';
import {
    QUERY_ERROR_EVENT,
    QUERY_RECOVERED_EVENT,
    type QueryErrorDetail,
    type QueryRecoveredDetail,
} from '../../../shared/lib/queryErrorEvents';
import { notify } from '../../../shared/lib/notify';
import { getErrorKind } from '../../../shared/lib/errorKind';

/** Tarmoq holati xabari (bitta, barqaror `id`). */
export const NETWORK_TOAST_ID = 'network-error';
/** «Aloqa tiklandi» (taxta `tizim-feedback` §04 — 3 s da yopiladi). */
export const NETWORK_RESTORED_TOAST_ID = 'network-restored';
export const NETWORK_RESTORED_DURATION_MS = 3000;
/** «Ma'lumotni yuklab bo'lmadi» xabari `id` si: prefiks + `status:matn` (bitta sabab — bitta xabar). */
export const QUERY_ERROR_TOAST_PREFIX = 'query-error:';
/** Bir xil sababli tarmoq xabari shu oraliqda qayta chiqmaydi (§01 dedupe). */
const NETWORK_TOAST_THROTTLE_MS = 4000;
/** Brauzer `offline` hodisasidan keyin «Internet aloqasi yo'q» shuncha kutib chiqadi (qisqa uzilish — xabarsiz). */
export const OFFLINE_EVENT_GRACE_MS = 2000;

/**
 * Tarmoq xabari ko'rinishi: `offline` — «Internet aloqasi yo'q»; `server` — javobsiz, lekin internet bor («Server javob
 * bermadi», aloqa qaytguncha turadi); `timeout` — vaqt tugadi («Server javob bermadi», fon javobidan yopilmaydi).
 */
type NetworkToastVariant = 'offline' | 'server' | 'timeout';

/**
 * Ilova darajasidagi xabarlar (dizayn v2, 3-bosqich): tarmoq va so'rov xatolari hamda `apiRequest`
 * natijasi — hammasi `notify()` orqali (`<Toaster />`, `app/providers/UiHost.tsx`). antd `notification`
 * ishlatilmaydi. Komponent ichidagi oddiy xabar uchun to'g'ridan-to'g'ri `notify.*` dan foydalaning.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

interface ApiRequestOptions<T = unknown> {
    /** Chaqiriladigan request funksiyasi */
    request: () => Promise<T>;
    /**
     * Muvaffaqiyatli bo'lganda ko'rsatiladigan xabar. Funksiya bo'lsa — javobdan
     * quriladi (masalan backend haqiqatda bajargan son, tanlanganlar soni emas).
     */
    successMessage?: string | ((data: T) => string);
    /** Qisman natija: `null` emas — muvaffaqiyat o'rniga shu ogohlantirish chiqadi (bajarilmaganlari sababi bilan). */
    partialWarning?: (data: T) => { title: string; description: string } | null;
    /** Xatolikda ko'rsatiladigan xabar */
    errorMessage?: string;
    /** Muvaffaqiyatdan keyin chaqiriladigan callback */
    onSuccess?: (data: T) => void;
    /** Xatolikda chaqiriladigan callback */
    onError?: (error: unknown) => void;
}

interface NotificationContextValue {
    /** Universal API request wrapper — avtomatik xabar (`notify`) ko'rsatadi */
    apiRequest: <T = unknown>(options: ApiRequestOptions<T>) => Promise<T | undefined>;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const NotificationContext = createContext<NotificationContextValue | null>(null);

// ─── Provider ─────────────────────────────────────────────────────────────────

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
    const queryClient = useQueryClient();
    const { t } = useTranslation('common');
    const lastNetworkToastRef = useRef<{ variant: NetworkToastVariant | null; at: number }>({ variant: null, at: 0 });
    /** Shu uzilishda javobsizlik xabari (`offline` / `server`) ko'rsatildimi — «Aloqa tiklandi» faqat shunda chiqadi. */
    const outageToastShownRef = useRef(false);
    /** Shu uzilishda o'qish (GET) xatosi xabar berdimi — keyingi o'qish xatolari uni qayta ochmaydi. */
    const readToastShownRef = useRef(false);
    /** Ochiq «Server javob bermadi» o'qish (GET) xatosidanmi — aloqa tiklanganda o'zi yopiladi. */
    const readTimeoutToastRef = useRef(false);

    /**
     * TARMOQ HOLATI (G6F68ti6, 1/3/8-bandlar; taxta `tizim-feedback` §04, `tizim-errors` 03):
     *  - javob kelmadi → internet yo'q bo'lsa «Internet aloqasi yo'q», ilova sayti ochilsa-yu API javob bermasa
     *    (`cause: "server"`, 2026-11-20 — Cloudflare/tunnel/server) — «Server javob bermadi»; vaqt tugadi (internet bor;
     *    GET — oxirgi jim urinishdan keyin, `shared/api/readRetry.ts`) → «Server javob bermadi» — bitta `id`; bir xil
     *    sabab 4 s ichida qayta chiqmaydi, boshqa sabab o'sha xabarni yangilaydi;
     *  - aloqa holat: javobsizlik xabari foydalanuvchi yopguncha emas, aloqa qaytguncha turadi («Qayta urinish»
     *    uni yopmaydi) va uzilishdan keyingi birinchi javobda o'zi yopiladi + «Aloqa tiklandi» (3 s) — faqat xabar
     *    ko'rsatilgan bo'lsa (faqat fon so'rovi jim yiqilgan bo'lsa — «tiklandi» ham chiqmaydi);
     *  - vaqt tugashidagi «Server javob bermadi» fon javobidan yopilmaydi — yiqilgan amalning yagona xabari bo'lishi
     *    mumkin; o'qish (GET) vaqti tugagan bo'lsa — birinchi muvaffaqiyatli javobda yopiladi (2026-12-07);
     *  - o'qish (GET) xatolari bir uzilishga BIR marta xabar beradi (2026-12-07, sekin tarmoq): foydalanuvchi yopgan
     *    xabar keyingi ro'yxat/qidiruv xatosidan qayta ochilmaydi — sahifa xatoni o'zida ko'rsatadi; amal xatosi
     *    esa har safar;
     *  - tiklanganda javobsiz yiqilgan faol so'rovlar «Qayta urinish»siz o'zi qayta so'raladi;
     *  - brauzer oflayn bo'lishi bilan (so'rov bo'lmasa ham) xabar darhol chiqadi; `online` da faol so'rovlar
     *    qayta yuboriladi, «tiklandi» esa faqat haqiqiy javobdan (captive portal — `auth/networkError.ts`).
     */
    useEffect(() => {
        const showNetworkToast = (variant: NetworkToastVariant, fromRead = false) => {
            const now = Date.now();
            const last = lastNetworkToastRef.current;
            if (last.variant === variant && now - last.at < NETWORK_TOAST_THROTTLE_MS) {
                return;
            }
            if (fromRead && readToastShownRef.current) return;

            lastNetworkToastRef.current = { variant, at: now };
            if (fromRead) readToastShownRef.current = true;
            readTimeoutToastRef.current = fromRead && variant === 'timeout';
            const internetDown = variant === 'offline';
            if (variant !== 'timeout') outageToastShownRef.current = true;
            notify.dismiss(NETWORK_RESTORED_TOAST_ID);
            notify.error(internetDown ? t('states.error.offline.title', { ns: 'ui' }) : t('toast.timeoutTitle', { ns: 'ui' }), {
                id: NETWORK_TOAST_ID,
                description: internetDown
                    ? t('states.error.offline.description', { ns: 'ui' })
                    : t('states.error.generic.descriptionNoStatus', { ns: 'ui' }),
                // ⚠️ `window.location.reload()` EMAS: internet hali qaytmagan bo'lsa
                // to'liq qayta yuklash sessiyani xavf ostiga qo'yardi (9w5Fq94s).
                action: {
                    label: t('retry'),
                    onClick: () => void queryClient.refetchQueries({ type: 'active' }),
                    keepOpen: variant !== 'timeout',
                },
            });
        };

        const handleNetworkError = (event: Event) => {
            const detail = (event as CustomEvent<Partial<NetworkErrorDetail> | null>).detail;
            // Eski shakl (`kind` siz) — kod bo'yicha.
            const kind: NetworkDownKind =
                detail?.kind ?? (getErrorKind({ code: detail?.code }) === 'timeout' ? 'timeout' : 'offline');
            const fromRead = detail?.method === 'get' || detail?.method === 'head';
            showNetworkToast(kind === 'timeout' ? 'timeout' : detail?.cause === 'server' ? 'server' : 'offline', fromRead);
        };

        const handleNetworkRestored = (event: Event) => {
            const { kind } = (event as CustomEvent<NetworkRestoredDetail>).detail;
            lastNetworkToastRef.current = { variant: null, at: 0 };
            readToastShownRef.current = false;
            void queryClient.refetchQueries({
                type: 'active',
                predicate: (query) => query.state.status === 'error' && isNetworkFailure(query.state.error),
            });
            if (kind !== 'offline') {
                // O'qish vaqti tugagan edi — javob keldi, xabar o'z ishini qildi.
                if (readTimeoutToastRef.current) notify.dismiss(NETWORK_TOAST_ID);
                readTimeoutToastRef.current = false;
                return;
            }
            readTimeoutToastRef.current = false;

            const outageToastShown = outageToastShownRef.current;
            outageToastShownRef.current = false;
            notify.dismiss(NETWORK_TOAST_ID);
            if (!outageToastShown) return;
            notify.success(t('toast.restoredTitle', { ns: 'ui' }), {
                id: NETWORK_RESTORED_TOAST_ID,
                description: t('toast.restoredDescription', { ns: 'ui' }),
                duration: NETWORK_RESTORED_DURATION_MS,
            });
        };

        // Brauzer `offline` i — holat darhol, xabar `OFFLINE_EVENT_GRACE_MS` dan keyin va faqat hali oflayn bo'lsa
        // (2026-11-20): Wi-Fi ↔ mobil almashganda `offline`→`online` bir soniya ichida keladi, xabar «miltillamasin».
        let offlineToastTimer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribeOnline = onlineManager.subscribe((online) => {
            clearTimeout(offlineToastTimer);
            if (!online) {
                markNetworkDown('offline');
                offlineToastTimer = setTimeout(() => {
                    if (onlineManager.isOnline()) return;
                    // Shu 2 s ichida yo'lda turgan so'rov javobi kelib, uzilish holatini tozalagan bo'lishi mumkin —
                    // qayta belgilanmasa, aloqa qaytganda «tiklandi» hodisasi kelmaydi va xabar ochiq qolib ketadi.
                    markNetworkDown('offline');
                    showNetworkToast('offline');
                }, OFFLINE_EVENT_GRACE_MS);
                return;
            }
            // `refetchOnReconnect` 30 s `staleTime` ichidagilarni so'ramaydi — ochiq sahifa to'liq yangilansin.
            void queryClient.refetchQueries({ type: 'active' });
        });

        window.addEventListener(NETWORK_ERROR_EVENT, handleNetworkError);
        window.addEventListener(NETWORK_RESTORED_EVENT, handleNetworkRestored);
        return () => {
            clearTimeout(offlineToastTimer);
            unsubscribeOnline();
            window.removeEventListener(NETWORK_ERROR_EVENT, handleNetworkError);
            window.removeEventListener(NETWORK_RESTORED_EVENT, handleNetworkRestored);
        };
    }, [queryClient, t]);

    const lastQueryErrorRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
    useEffect(() => {
        /**
         * G6F68ti6 (5-band, ega roziligi 2026-10-25): «Ma'lumotni yuklab bo'lmadi» — bitta sabab uchun bitta xabar
         * (`id` sabab bo'yicha), unga bog'langan so'rovlar (`queryHash`) hammasi tiklansa yoki keshdan olinsa —
         * xabar o'zi yopiladi. `queryHash` siz xato (testlar, eski chaqiruv) — avvalgidek, foydalanuvchi yopguncha.
         */
        const openErrors = new Map<string, Set<string>>();
        const handleQueryError = (event: Event) => {
            const { status, message, queryHash } = (event as CustomEvent<QueryErrorDetail>).detail;
            const description =
                status === 403 ? t('queryErrorForbidden') : status >= 500 ? t('queryErrorServer', { status }) : message ?? t('queryErrorGeneric', { status });
            const key = `${status}:${description}`;
            const id = `${QUERY_ERROR_TOAST_PREFIX}${key}`;
            if (queryHash) {
                const hashes = openErrors.get(id) ?? new Set<string>();
                hashes.add(queryHash);
                openErrors.set(id, hashes);
            }
            // Bir sahifadagi bir nechta so'rov bir xil sabab bilan yiqilsa — bitta bildirishnoma.
            const now = Date.now();
            if (lastQueryErrorRef.current.key === key && now - lastQueryErrorRef.current.at < 4000) return;
            lastQueryErrorRef.current = { key, at: now };
            notify.error(t('queryErrorTitle'), { id, description });
        };
        const handleQueryRecovered = (event: Event) => {
            const { queryHash } = (event as CustomEvent<QueryRecoveredDetail>).detail;
            for (const [id, hashes] of openErrors) {
                if (!hashes.delete(queryHash) || hashes.size > 0) continue;
                openErrors.delete(id);
                notify.dismiss(id);
                // Xuddi shu sabab qayta yiqilsa — darhol yangi xabar (4 s dedupe yopilgan xabarni ushlab qolmasin).
                if (`${QUERY_ERROR_TOAST_PREFIX}${lastQueryErrorRef.current.key}` === id) {
                    lastQueryErrorRef.current = { key: "", at: 0 };
                }
            }
        };
        window.addEventListener(QUERY_ERROR_EVENT, handleQueryError);
        window.addEventListener(QUERY_RECOVERED_EVENT, handleQueryRecovered);
        return () => {
            window.removeEventListener(QUERY_ERROR_EVENT, handleQueryError);
            window.removeEventListener(QUERY_RECOVERED_EVENT, handleQueryRecovered);
        };
    }, [t]);

    /**
     * Universal API request wrapper.
     * Response statusCode ni avtomatik tahlil qiladi va notification ko'rsatadi.
     */
    const apiRequest = async <T = unknown>({
        request,
        successMessage = t('operationCompleted'),
        partialWarning,
        errorMessage,
        onSuccess,
        onError,
    }: ApiRequestOptions<T>): Promise<T | undefined> => {
        try {
            const data = await request();

            const partial = partialWarning?.(data) ?? null;
            if (partial) {
                notify.warning(partial.title, { description: partial.description, duration: 12_000 });
                onSuccess?.(data);
                return data;
            }

            let description: string;
            try {
                description = typeof successMessage === 'function' ? successMessage(data) : successMessage;
            } catch {
                // So'rov bajarilgan — xabar quruvchining xatosi uni "xato" qilib
                // ko'rsatmasin (foydalanuvchi bajarilgan amalni qaytarmasin).
                description = t('operationCompleted');
            }

            notify.success(t('success'), { description });

            onSuccess?.(data);
            return data;
        } catch (error: unknown) {
            // Javobsiz xato (G6F68ti6, 4-band): interceptor bitta «Internet aloqasi yo'q» / «Server javob bermadi»
            // xabarini ko'rsatgan — ikkinchi «Xatolik» chiqmaydi.
            if (!isNetworkFailure(error)) {
                notify.error(t('error'), {
                    description: getBackendErrorMessage(error) ?? errorMessage ?? t('serverRequestError'),
                });
            }

            onError?.(error);
            return undefined;
        }
    };

    return (
        <NotificationContext.Provider value={{ apiRequest }}>
            {children}
        </NotificationContext.Provider>
    );
};

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Notification tizimiga murojaat qilish uchun hook.
 * Faqat `<NotificationProvider>` ichida ishlatilishi shart.
 */
export const useAppNotification = (): NotificationContextValue => {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useAppNotification must be used within <NotificationProvider>');
    }
    return context;
};
