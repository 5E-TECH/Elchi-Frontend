import { useCallback } from "react";
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import type { RootState } from "../../../app/config/store";
import { useSettings } from "../../../entities/settings";
import {
  hasAnyPushChoice,
  readPushChoice,
  usePushChoice,
  usePushPermission,
  writePushChoice,
} from "../lib/deviceChoice";
import {
  fetchPushPublicKey,
  getReadyRegistration,
  isPushSupported,
  saveSubscription,
  subscribeDevice,
  unsubscribeDevice,
} from "../lib/pushClient";

/** `registered` — SW bor (dev rejimda yo'q); `connected` — obuna bor va server uni saqladi. */
export type PushDevice = { registered: boolean; connected: boolean };

const NOT_CONNECTED: PushDevice = { registered: true, connected: false };

/**
 * Oflaynda so'rov internetni kutib turmaydi (sukut `online` rejimi), darhol yiqiladi: aks holda «Yoqish» bosilganda
 * tugma cheksiz aylanar, tushuntirish oynasini yopib ham bo'lmasdi. Internet qaytgach o'zi takrorlanadi.
 */
const FAIL_OFFLINE = { networkMode: "always", refetchOnReconnect: true } as const;

export const pushPublicKeyQuery = queryOptions({
  ...FAIL_OFFLINE,
  queryKey: ["push", "public-key"],
  queryFn: fetchPushPublicKey,
  staleTime: Infinity,
  retry: false,
  // Fon so'rovi: yiqilsa umumiy xato xabari chiqmaydi — holat push blokining o'zida yoziladi.
  meta: { silentError: true },
});

/**
 * Qurilmani foydalanuvchi TANLOVIGA moslaydi (`lib/deviceChoice.ts`). Har ochilishda va tanlov o'zgarganda.
 *
 * - `on` + brauzer ruxsati bor → obuna joriy VAPID kalit bilan ochiladi va serverga yoziladi (idempotent). Server
 *   push'i o'chiq (`enabled: false`) yoki kalit so'rovi yiqildi → mavjud obunaga tegilmaydi.
 * - `off` → obuna o'chiriladi.
 * - Tanlov yo'q → obuna ochilmaydi (jim avto-obuna yo'q). Qurilmada obuna TURGAN bo'lsa:
 *     • shu qurilmada hech kim tanlov qilmagan va hisobda push yoqilgan — belgidan oldin yoqqan odam, `on` bo'ladi;
 *     • aks holda u boshqa odamniki — o'chiriladi, uning xabarlari bu odamga ko'rinmasin;
 *     • hisob sozlamasi hali noma'lum — tegilmaydi.
 */
const syncDevice = async (
  queryClient: QueryClient,
  userId: string,
  accountPush: boolean | undefined,
): Promise<PushDevice> => {
  const registration = await getReadyRegistration();
  if (!registration) return { registered: false, connected: false };
  const current = await registration.pushManager.getSubscription();

  if (current && readPushChoice(userId) === null) {
    if (accountPush === undefined) return NOT_CONNECTED;
    if (accountPush && !hasAnyPushChoice()) writePushChoice(userId, "on");
  }
  if (readPushChoice(userId) !== "on") {
    if (current) await unsubscribeDevice();
    return NOT_CONNECTED;
  }
  if (Notification.permission !== "granted") return NOT_CONNECTED;

  let publicKey: string | null = null;
  try {
    const server = await queryClient.fetchQuery({ ...pushPublicKeyQuery, staleTime: 0 });
    if (!server.enabled) return NOT_CONNECTED;
    publicKey = server.public_key;
  } catch (error) {
    if (!current) throw error;
  }
  const subscription = publicKey ? await subscribeDevice(publicKey) : current;
  if (!subscription) return NOT_CONNECTED;
  await saveSubscription(subscription);
  return { registered: true, connected: true };
};

/**
 * Moslash navbat bilan: ilova ochilishidagi tekshiruv hali ketayotganda foydalanuvchi «Yoqish» bossa, eski yurish
 * yangi ochilgan obunani o'chirib yubormasin. Har yurish tanlovni boshlangan paytida qaytadan o'qiydi.
 */
let running: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(run: () => Promise<T>): Promise<T> => {
  const next = running.then(run, run);
  running = next.catch(() => undefined);
  return next;
};

/** Qurilma holati — bitta umumiy kesh: `PushSync`, taklif kartasi, `/inbox` va Sozlamalar bir narsani ko'radi. */
export const usePushDevice = () => {
  const queryClient = useQueryClient();
  const userId = useSelector((state: RootState) => state.role.id);
  const choice = usePushChoice(userId);
  const permission = usePushPermission();
  const settings = useSettings();
  const accountPush = settings.data?.notifications.push;

  const options = queryOptions({
    ...FAIL_OFFLINE,
    queryKey: ["push", "device", userId],
    queryFn: () => inTurn(() => syncDevice(queryClient, userId ?? "", accountPush)),
    staleTime: Infinity,
    retry: false,
    meta: { silentError: true },
  });
  const device = useQuery({
    ...options,
    // Tanlov yo'q bo'lsa hisob sozlamasi kutiladi (yuqoridagi «belgidan oldin yoqqan odam»).
    enabled: isPushSupported() && Boolean(userId) && (choice !== null || !settings.isLoading),
  });

  /** Tanlov hozirgina o'zgardi — qurilma darhol moslanadi; natija yoki xato chaqiruvchiga. */
  const syncNow = async (): Promise<PushDevice> => {
    await queryClient.cancelQueries({ queryKey: options.queryKey });
    return queryClient.fetchQuery({ ...options, staleTime: 0 });
  };

  /** Fonda qayta tekshirish (ruxsat qaytdi, brauzer obunani almashtirdi); ketayotgan tekshiruv bo'lsa — o'shaning o'zi. */
  const refresh = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ["push", "device"] }, { cancelRefetch: false }),
    [queryClient],
  );

  return { userId, choice, permission, device, syncNow, refresh };
};
