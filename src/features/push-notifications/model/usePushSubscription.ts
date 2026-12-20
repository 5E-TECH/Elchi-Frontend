import { useQuery } from "@tanstack/react-query";
import { announcePushPermission, writePushChoice } from "../lib/deviceChoice";
import { isPushSupported } from "../lib/pushClient";
import { pushPublicKeyQuery, usePushDevice } from "./pushDevice";

/**
 * - `unsupported`: brauzerda Push API yo'q (masalan iOS Safari tabi) yoki SW ro'yxatdan o'tmagan (dev rejim);
 * - `unavailable`: server tomonda push o'chiq (VAPID yo'q);
 * - `denied`: foydalanuvchi brauzerda rad etgan — QAYTA SO'RALMAYDI;
 * - `failed`: yoqilgan va ruxsat bor, lekin obuna ochilmadi yoki serverga yozilmadi — xabar kelmaydi;
 * - `enabled` / `disabled`: shu qurilma ulangan / ulanmagan.
 */
export type PushStatus =
  | "loading"
  | "unsupported"
  | "unavailable"
  | "denied"
  | "failed"
  | "enabled"
  | "disabled";

/** `unavailable` — ruxsat berildi, lekin server push'i o'chiq: tanlov saqlanadi, server yoqilgach o'zi ulanadi. */
export type EnableResult = "enabled" | "denied" | "dismissed" | "unavailable";

/**
 * Qurilma bloki holati (dizayn v2: Sozlamalar → Bildirishnomalar, `/inbox`): `PushStatus` dagidek, faqat `disabled`
 * ikkiga bo'linadi — `default` (brauzer hali so'ramagan) va `granted-off` (ruxsat bor, lekin push o'chiq).
 */
export type PushDeviceState = Exclude<PushStatus, "disabled"> | "default" | "granted-off";

export const toPushDeviceState = (status: PushStatus, permission: NotificationPermission): PushDeviceState => {
  if (status !== "disabled") return status;
  return permission === "granted" ? "granted-off" : "default";
};

export const usePushSubscription = () => {
  const supported = isPushSupported();
  const { userId, choice, permission, device, syncNow } = usePushDevice();
  // Kalit so'rovi faqat SW bor joyda: dev rejimda va qo'llamaydigan brauzerda serverga ortiqcha so'rov yo'q.
  const publicKey = useQuery({ ...pushPublicKeyQuery, enabled: Boolean(device.data?.registered) });
  const wanted = choice === "on" && permission === "granted";
  // Qayta urinish ketayotganda ham sabab va tugma joyida turadi (so'rov holati shu payt yana `pending` bo'ladi).
  const failing = device.isError || (device.isPending && device.errorUpdateCount > 0);

  let status: PushStatus;
  if (!supported) status = "unsupported";
  else if (permission === "denied") status = "denied";
  else if (wanted && failing) status = "failed";
  else if (device.isPending || publicKey.isLoading) status = "loading";
  else if (device.data && !device.data.registered) status = "unsupported";
  else if (wanted && device.data?.connected) status = "enabled";
  else if (publicKey.data && !publicKey.data.enabled) status = "unavailable";
  else status = "disabled";

  /**
   * ⚠️ Foydalanuvchi BOSGAN tugma ichidan chaqirilishi SHART: brauzer oynasi faqat user gesture ichida ochiladi
   * (iOS talabi, Chrome jazosidan himoya). Shuning uchun `requestPermission` BIRINCHI qadam — undan oldin await
   * yo'q. Ruxsat allaqachon berilgan bo'lsa brauzer oynasi chiqmaydi — darhol obuna.
   */
  const enable = async (): Promise<EnableResult> => {
    const result = await Notification.requestPermission();
    announcePushPermission();
    if (result === "denied") return "denied";
    if (result !== "granted") return "dismissed";
    if (!userId) throw new Error("push-user-missing");
    writePushChoice(userId, "on");
    return (await syncNow()).connected ? "enabled" : "unavailable";
  };

  /** Faqat SHU qurilmada o'chadi — boshqa telefon va kompyuterdagi obunalarga tegilmaydi. */
  const disable = async () => {
    if (!userId) return;
    writePushChoice(userId, "off");
    await syncNow();
  };

  return {
    status,
    permission,
    state: toPushDeviceState(status, permission),
    /** Taklif kartasi uchun: server push'i yoqilgani ANIQ (so'rov yiqilsa yoki hali kelmagan bo'lsa — `false`). */
    available: publicKey.data?.enabled === true,
    enable,
    disable,
  };
};
