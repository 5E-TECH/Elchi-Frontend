import http from "node:http";
import https from "node:https";
import { afterEach, vi } from "vitest";
import { toastStore } from "../shared/lib/notify";
import { getConfirmSnapshot, removeConfirm } from "../shared/ui/primitives/dialog/confirmStore";
import { i18nReady } from "../i18n";

/**
 * `node` muhitidagi (DOM'siz) unit testlar setup'i — `src/test/nodeEnvironmentTests.ts`. `setup.ts` ning DOM'ga
 * tegishli bo'lmagan qismi: jsdom, testing-library, jest-dom va brauzer soxtalari (ResizeObserver, matchMedia, …) yo'q.
 */

// Modul darajasidagi `i18n.t` sxemalari test fayli yuklanishidan oldin tayyor bo'lsin (`setup.ts` dagidek).
await i18nReady;

// Haqiqiy tarmoq so'rovi testni yiqitadi (`setup.ts` dagi XMLHttpRequest qo'riqchisining `node` nusxasi: axios bu
// muhitda `http`/`https` adapteri bilan ishlaydi).
const realRequests: string[] = [];
const describeRequest = (protocol: string, target: unknown) => {
  if (typeof target === "string" || target instanceof URL) return String(target);
  const options = (target ?? {}) as http.RequestOptions;
  const port = options.port ? `:${options.port}` : "";
  return `${options.method ?? "GET"} ${protocol}://${options.hostname ?? options.host ?? "?"}${port}${options.path ?? ""}`;
};
for (const [protocol, module] of [
  ["http", http],
  ["https", https],
] as const) {
  const nativeRequest = module.request;
  module.request = function (...args: unknown[]) {
    realRequests.push(describeRequest(protocol, args[0]));
    return (nativeRequest as (...rest: unknown[]) => http.ClientRequest).apply(module, args);
  } as typeof module.request;
}

afterEach(() => {
  // `notify()` va `confirm()` do'konlari modul darajasida — testlar bir-biriga xabar/so'rov qoldirmasin (`setup.ts`).
  for (const request of getConfirmSnapshot().requests) removeConfirm(request.id);
  toastStore.reset();
  vi.clearAllMocks();
  if (realRequests.length > 0) {
    const list = realRequests.splice(0).join(", ");
    throw new Error(`Unit testda haqiqiy tarmoq so'rovi: ${list} — so'rovni mock qiling (masalan vi.spyOn(api, "get"))`);
  }
});
