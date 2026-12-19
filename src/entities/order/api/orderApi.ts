import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, LONG_REQUEST_TIMEOUT_MS } from "../../../shared/api/api";
import { API_ENDPOINTS } from "../../../shared/api";
import { refreshAfterAction } from "../../../shared/lib/unknownOutcome";
import type {
    CreateOrderRequest,
    ExternalOrdersParams,
    ExternalOrdersResponse,
    OrderListParams,
    OrderListResponse,
} from "../types/order";

export const ORDER_KEY = "orders";

export interface CreateOrderMutationInput {
    data: CreateOrderRequest;
    /** Shu tarkibning kaliti — `useCreateOrderIdempotencyKeys().take(data)`. */
    idempotencyKey: string;
}

export interface AssignCourierRequest {
    courier_id: string;
    order_ids: string[];
}

export const useOrders = () => {
    const client = useQueryClient();

    /**
     * `POST /orders` + `Idempotency-Key` (gpCIsGjH): kalit bitta tarkibga bitta — javobi kelmagan urinish (20 s
     * timeout, tarmoq) qayta yuborilsa AYNI kalit ketadi va backend ikkinchi buyurtma yaratmaydi
     * (`useCreateOrderIdempotencyKeys`). `retry` yo'q (mutatsiya sukuti) — qayta urinish faqat qo'lda.
     *
     * Yangilash KUTILMAYDI (2026-11-20): buyurtma serverda yaratilgan — forma darhol tozalanadi va «Yaratildi»
     * chiqadi. Ilgari tugma barcha ochiq buyurtma ro'yxatlari, sonlar, bosh sahifa va ombor qayta yuklanguncha (20 s
     * gacha) aylanardi — sekin internetda har buyurtmaga bir necha soniya qo'shilardi. Ro'yxatlar fonda yangilanadi.
     */
    const createOrder = useMutation({
        mutationFn: ({ data, idempotencyKey }: CreateOrderMutationInput) =>
            api
                .post(API_ENDPOINTS.ORDERS.BASE, data, { headers: { "Idempotency-Key": idempotencyKey } })
                .then((res) => res.data),
        onSuccess: () => {
            void Promise.all([
                client.invalidateQueries({ queryKey: [ORDER_KEY], refetchType: "active" }),
                client.invalidateQueries({ queryKey: ["dashboard"], refetchType: "active" }),
                // Shu mijozga keyingi buyurtmada «yangi buyurtma bor» ogohlantirishi (`entities/customer`) va ombor
                // qoldig'i («Omborda: N» — buyurtma omborda band qiladi).
                client.invalidateQueries({ queryKey: ["customer-suggest"] }),
                client.invalidateQueries({ queryKey: ["warehouses"] }),
            ]);
        },
    });

    const useGetOrders = (
        params?: OrderListParams,
        enabled = true,
        refetchInterval?: (data: OrderListResponse | undefined) => number | false,
        /**
         * `silentError` — xato umumiy bildirishnoma bermaydi (masalan filtr varaqasidagi yordamchi son).
         * `silentErrorWhenCached` — faqat keshda ma'lumot bo'lsa (OR-1: sahifa «Ro'yxat yangilanmadi» ni o'zi
         * chizadi); `refetchOnWindowFocus` — ilovaga qaytganda qayta so'rash (faqat shu so'rovda).
         */
        options?: {
            silentError?: boolean;
            silentErrorWhenCached?: boolean;
            refetchOnWindowFocus?: boolean;
            /**
             * Javobsiz / vaqt tugagan xato global «Internet aloqasi yo'q» ni ochmaydi — sahifa xatoni o'zida ko'rsatadi
             * (2026-12-07, sekin tarmoq). Server xatosi (5xx) xabari — `silentError` / `silentErrorWhenCached`.
             */
            silentNetworkError?: boolean;
        },
    ) => {
        const queryKey = [ORDER_KEY, params];
        const silentError =
            Boolean(options?.silentError) ||
            (Boolean(options?.silentErrorWhenCached) && client.getQueryData(queryKey) !== undefined);
        const silentNetwork = silentError || Boolean(options?.silentNetworkError);
        return useQuery<OrderListResponse>({
            queryKey,
            // Xato sahifaning o'zida (yoki umuman) ko'rsatiladigan bo'lsa — javobsizlikda ham global tarmoq xabari
            // ochilmaydi (`silentNetworkError`, 2026-11-20): keshdagi ro'yxatning har daqiqalik yangilanishi
            // «Internet aloqasi yo'q» chiqarmaydi, sahifa «Ro'yxat yangilanmadi» ni o'zi chizadi.
            // `signal` (2026-12-07): filtr/qidiruv/sahifa almashsa eskirgan so'rov bekor qilinadi.
            queryFn: ({ signal }) =>
                api
                    .get(API_ENDPOINTS.ORDERS.BASE, { params, signal, ...(silentNetwork ? { silentNetworkError: true } : {}) })
                    .then((res) => res.data),
            enabled,
            placeholderData: (prev) => prev,
            refetchInterval: refetchInterval ? (query) => refetchInterval(query.state.data) : undefined,
            // Berilgan bo'lsa aniq (to'xtatilganda `false`) — global sukutga tayanmaydi.
            ...(options?.refetchOnWindowFocus !== undefined ? { refetchOnWindowFocus: options.refetchOnWindowFocus } : {}),
            ...(silentError ? { meta: { silentError: true } } : {}),
        });
    };

    const useGetExternalOrders = (params?: ExternalOrdersParams) =>
        useQuery<ExternalOrdersResponse>({
            queryKey: [ORDER_KEY, "external", params],
            queryFn: () =>
                api.get(API_ENDPOINTS.ORDERS.EXTERNAL, { params }).then((res) => res.data),
            placeholderData: (prev) => prev,
        });

    const assignCourier = useMutation({
        mutationFn: (data: AssignCourierRequest) =>
            api
                .post(API_ENDPOINTS.ORDERS.ASSIGN_COURIER, data, { timeout: LONG_REQUEST_TIMEOUT_MS })
                .then((res) => res.data),
        // Xatoda ham: ko'p buyurtmada javob kechiksa ham biriktirish serverda tugaydi — ro'yxat eski holatda qolmasin.
        onSettled: (_data, error) =>
            refreshAfterAction(error, () => {
                void client.invalidateQueries({ queryKey: [ORDER_KEY], refetchType: "active" });
                void client.invalidateQueries({ queryKey: ["dashboard"] });
                // `/scan/:token` → «Kuryerga biriktirish» → orqaga: skan natijasi eski holat bilan qolmasin.
                void client.invalidateQueries({ queryKey: ["scan-detail"], refetchType: "none" });
            }),
    });

    return { createOrder, useGetOrders, useGetExternalOrders, assignCourier };
};
