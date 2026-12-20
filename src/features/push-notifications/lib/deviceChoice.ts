import { useSyncExternalStore } from "react";
import { isPushSupported } from "./pushClient";

/**
 * SHU QURILMADA PUSH KERAKMI — foydalanuvchining tanlovi (`elchi_push:<userId>` = `on` | `off`).
 *
 * Kalit foydalanuvchi VA qurilma bo'yicha: brauzer ruxsati qurilmaga beriladi, umumiy telefonga esa boshqa odam ham
 * kiradi — birining «yoqilgan»i ikkinchisiga o'tmasin. Hisob sozlamasi (`settings.notifications.push`) bitta
 * qurilmada o'chirilsa hamma qurilmada o'chirardi, shuning uchun tanlov endi shu yerda.
 *
 * - `on`  — yoqilgan: ilova har ochilganda obunani tekshiradi va serverga yangidan yozadi;
 * - `off` — o'chirilgan yoki taklif kartasi yopilgan: o'zi yoqilmaydi, karta ham qaytmaydi;
 * - yo'q  — hali tanlanmagan: taklif kartasi chiqadi.
 *
 * Belgi chiqishda (logout) O'CHMAYDI: o'sha odam qayta kirsa qurilmasi o'zi ulanadi.
 */
export type PushChoice = "on" | "off";

export const PUSH_CHOICE_PREFIX = "elchi_push:";

/** Saqlash bloklangan bo'lsa (xususiy rejim) tanlov hech bo'lmasa sahifa yopilguncha ishlaydi. */
const unsaved = new Map<string, PushChoice>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

const toChoice = (value: string | null): PushChoice | null => (value === "on" || value === "off" ? value : null);

export const readPushChoice = (userId: string | null | undefined): PushChoice | null => {
  if (!userId) return null;
  const memory = unsaved.get(userId);
  if (memory) return memory;
  try {
    return toChoice(window.localStorage.getItem(PUSH_CHOICE_PREFIX + userId));
  } catch {
    return null;
  }
};

export const writePushChoice = (userId: string, choice: PushChoice) => {
  try {
    window.localStorage.setItem(PUSH_CHOICE_PREFIX + userId, choice);
    unsaved.delete(userId);
  } catch {
    unsaved.set(userId, choice);
  }
  emit();
};

/** Shu qurilmada kimdir (istalgan foydalanuvchi) tanlov qilganmi — belgilar paydo bo'lguncha eski holat shu bilan ajraladi. */
export const hasAnyPushChoice = (): boolean => {
  if (unsaved.size > 0) return true;
  try {
    return Object.keys(window.localStorage).some((key) => key.startsWith(PUSH_CHOICE_PREFIX));
  } catch {
    return false;
  }
};

const readPermission = (): NotificationPermission => (isPushSupported() ? Notification.permission : "default");

/** Brauzer oynasiga javob berildi — ruxsatni o'qiydigan hamma joy darhol yangilanadi. */
export const announcePushPermission = emit;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Boshqa tabda o'zgargan tanlov va brauzer sozlamasidan qaytgan foydalanuvchi.
  window.addEventListener("storage", listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    document.removeEventListener("visibilitychange", listener);
  };
};

export const usePushChoice = (userId: string | null | undefined) =>
  useSyncExternalStore(subscribe, () => readPushChoice(userId), () => null);

/**
 * Brauzer ruxsati — HAR DOIM brauzerning o'zidan o'qiladi, alohida «rad etilgan» belgisi saqlanmaydi: ilgari
 * foydalanuvchi ruxsatni sozlamadan asliga qaytarsa ham (`default`) belgi tugmani «bloklangan» holatda qotirib qo'yardi.
 */
export const usePushPermission = () =>
  useSyncExternalStore(subscribe, readPermission, (): NotificationPermission => "default");
