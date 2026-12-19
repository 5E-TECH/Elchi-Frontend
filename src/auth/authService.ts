import axios from "axios";
import type { QueryClient } from "@tanstack/react-query";
import store from "../app/config/store";
import { queryKeys } from "../shared/config/queryKeys";
import { setId, setName, setRegion, setRole, removeRole } from "../shared/model/roleSlice";
import { BASE_URL } from "../shared/const";
import { API_ENDPOINTS } from "../shared/api";
import { withOutageLog, withOutageTrace } from "../shared/api/outageLog";
import {
  loginSuccess,
  logout as logoutAction,
  setAppInitializing,
  setProfile,
  setError,
  setSessionRestore,
} from "../entities/user/model/slice";
import tokenStorage from "./tokenStorage";
import type { User } from "../entities/user/model/types";
import { clearStoredUiPreferences } from "../shared/lib/preferencesStorage";
import {
  classifyNetworkFailure,
  emitNetworkError,
  emitNetworkRestored,
  isNetworkFailure,
  isTransientAuthFailure,
  NETWORK_RESTORED_EVENT,
} from "./networkError";
import {
  clearLoginNotice,
  holdLoginNoticeUntilReload,
  peekLoginNotice,
  peekLoginNoticeDetails,
  releaseLoginNoticeHold,
  rememberLoginNotice,
  resetLoginNoticeHoldForTests,
  type RevokedReason,
} from "./loginNotice";
import { loadAppLocales } from "../i18n";
import { deviceIdHeaders } from "./deviceId";
import { deviceNameHeaders } from "./deviceName";
import { clearPasswordChangeFlag, syncPasswordChangeFlag, syncPasswordChangeFromToken } from "./passwordChange";
import {
  bumpLoginEpoch,
  getLoginEpoch,
  isRefreshSuperseded,
  loginHappenedSince,
  markLogins,
  noteLoginAttempt,
  supersededRefreshError,
} from "./loginEpoch";

type LoginCredentials = {
  phone_number: string;
  password: string;
};

type LoginResponse = {
  accessToken: string;
  accessTokenExpiresAt?: number | null;
  refreshTokenExpiresAt?: number | null;
  refreshTokenWarnAt?: number | null;
  access_token_expires_at?: number | null;
  refresh_token_expires_at?: number | null;
  refresh_token_warn_at?: number | null;
};

type RefreshResponse = {
  accessToken: string;
  accessTokenExpiresAt?: number | null;
  refreshTokenExpiresAt?: number | null;
  refreshTokenWarnAt?: number | null;
  access_token_expires_at?: number | null;
  refresh_token_expires_at?: number | null;
  refresh_token_warn_at?: number | null;
};

type AuthenticatedUser = User & {
  region?: {
    name?: string;
  };
};

/** Bootstrap (profil, token yangilash) tezroq taslim bo'lsin — 15 s. */
export const AUTH_TIMEOUT_MS = 15_000;

export const authClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  timeout: AUTH_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
});
// Kirish, profil va token yangilash uzilishlari ham jurnalga tushadi (`shared/api/outageLog.ts`).
authClient.defaults.adapter = withOutageLog(withOutageTrace(axios.getAdapter(authClient.defaults.adapter)));

// Sekin internet (login sahifasi): `offline` dan keyin ochilgan «Internet aloqasi yo'q» xabari faqat `api` javobidan
// yopilardi — /login da esa barcha so'rovlar shu klientda, xabar kirishdan keyin ham osilib qolardi va har qanday
// keyingi xato (masalan «Parol noto'g'ri») bilan yonma-yon turardi. Server javob berdi (xato bo'lsa ham) — aloqa bor.
authClient.interceptors.response.use(
  (response) => {
    emitNetworkRestored();
    return response;
  },
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response) emitNetworkRestored();
    return Promise.reject(error);
  },
);

let initPromise: Promise<void> | null = null;
const LOGOUT_SKIP_REFRESH_KEY = "elchi_skip_refresh_once";
const LOGOUT_SKIP_REFRESH_MS = 10_000;

const markLogoutSkipRefresh = () => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.setItem(LOGOUT_SKIP_REFRESH_KEY, String(Date.now()));
  } catch {
    // Ignore storage failures and continue logout flow.
  }
};

/** Parol bilan kirildi — «hozirgina chiqildi, tiklama» oralig'i tugadi (aks holda 10 s ichida F5 yangi sessiyani o'chirardi). */
const clearLogoutSkipRefresh = () => {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(LOGOUT_SKIP_REFRESH_KEY);
  } catch {
    // Saqlash joyi yopiq — bayroq ham yozilmagan.
  }
};

const shouldSkipRefreshAfterLogout = () => {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const logoutAt = Number(window.sessionStorage.getItem(LOGOUT_SKIP_REFRESH_KEY));
    const shouldSkip = Number.isFinite(logoutAt) && Date.now() - logoutAt < LOGOUT_SKIP_REFRESH_MS;

    if (!shouldSkip) {
      window.sessionStorage.removeItem(LOGOUT_SKIP_REFRESH_KEY);
    }

    return shouldSkip;
  } catch {
    return false;
  }
};

/**
 * Qidiruvdan «/» ga kelgan yangi tashrifchi (2026-11-06): `index.html` dagi birinchi skript sessiya belgisi yo'q bo'lsa
 * manzilni `/login` ga almashtiradi (tez yo'l) va `ROOT_RESTORE_KEY` qo'yadi. Belgi muvaffaqiyatli kirish / tiklashda
 * yoziladi, chiqish yoki sessiya topilmaganda o'chiriladi. Nomlar `index.html` dagi skript bilan AYNAN bir xil.
 */
const HAD_SESSION_KEY = "elchi_had_session";
const ROOT_RESTORE_KEY = "elchi_root_restore";

const markHadSession = () => {
  try {
    window.localStorage.setItem(HAD_SESSION_KEY, "1");
  } catch {
    // Saqlab bo'lmasa — keyingi tashrifda «/» tez yo'ldan ochiladi, sessiya baribir fonda tiklanadi.
  }
};

/** `/login` ga «/» dan o'tkazilganmi (bir marta o'qiladi). */
const consumeRootRestore = () => {
  if (typeof window === "undefined") return false;
  try {
    const flagged = window.sessionStorage.getItem(ROOT_RESTORE_KEY) === "1";
    window.sessionStorage.removeItem(ROOT_RESTORE_KEY);
    return flagged;
  } catch {
    return false;
  }
};

const syncUserContext = (user: AuthenticatedUser) => {
  tokenStorage.setAuthIdentity({ id: user.id, role: user.role });
  store.dispatch(setProfile(user));
  store.dispatch(setRole(user.role));
  store.dispatch(setId(user.id));
  store.dispatch(setName(user.name));

  if (user.region?.name) {
    store.dispatch(setRegion(user.region.name));
  }
};

const resetClientAuthState = () => {
  tokenStorage.clear();
  clearPasswordChangeFlag();
  store.dispatch(logoutAction());
  store.dispatch(removeRole());
  store.dispatch(setError(null));

  if (typeof window !== "undefined") {
    window.localStorage.removeItem("name");
    window.localStorage.removeItem("region");
    window.localStorage.removeItem(HAD_SESSION_KEY);
    clearStoredUiPreferences();
  }
};

const persistSessionMetadata = (response: LoginResponse | RefreshResponse) => {
  markHadSession();
  tokenStorage.setSessionMetadata({
    accessTokenExpiresAt: response.accessTokenExpiresAt ?? response.access_token_expires_at ?? null,
    refreshTokenExpiresAt: response.refreshTokenExpiresAt ?? response.refresh_token_expires_at ?? null,
    refreshTokenWarnAt: response.refreshTokenWarnAt ?? response.refresh_token_warn_at ?? null,
  });
};

/**
 * Yagona profil keshi (z87E6tdQ): `AuthBootstrap` ilovaning `QueryClient` ini bog'laydi — profil `useSettings` va
 * `useGetMyProfile` bilan bitta kesh kaliti orqali olinadi: parallel so'rovlar bitta, javob ularga ham yoziladi.
 */
let profileCache: QueryClient | null = null;

export const bindProfileCache = (client: QueryClient | null) => {
  profileCache = client;
};

const requestMyProfile = (accessToken: string) =>
  authClient
    .get<{ data?: AuthenticatedUser }>(API_ENDPOINTS.AUTH.MY_PROFILE, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    .then((response) => response.data);

export const fetchMyProfile = async (accessToken?: string) => {
  const resolvedAccessToken = accessToken ?? tokenStorage.getAccessToken();

  if (!resolvedAccessToken) {
    throw new Error("Access token is missing");
  }

  // Har chaqiruv yangi javob oladi (`staleTime: 0`); qayta urinish va xato xabari — chaqiruvchida.
  const body = profileCache
    ? await profileCache.fetchQuery({
        queryKey: queryKeys.myProfile,
        queryFn: () => requestMyProfile(resolvedAccessToken),
        staleTime: 0,
        retry: false,
        meta: { silentError: true },
      })
    : await requestMyProfile(resolvedAccessToken);

  const user = body?.data;

  if (!user) {
    throw new Error("Profile payload is missing");
  }

  syncUserContext(user);
  return user;
};

/** Bootstrap'da profil so'rovi tarmoq sababli yiqilsa — 1 s va 3 s dan keyin qayta urinish. */
export const PROFILE_RETRY_DELAYS_MS = [1_000, 3_000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchMyProfileWithRetry = async (accessToken?: string) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchMyProfile(accessToken);
    } catch (error) {
      if (!isNetworkFailure(error) || attempt >= PROFILE_RETRY_DELAYS_MS.length) throw error;
      await wait(PROFILE_RETRY_DELAYS_MS[attempt]);
    }
  }
};

/**
 * Sessiya faqat server "ruxsat yo'q" desa (401/403) yoki holat buzilgan bo'lsa
 * tozalanadi. Tarmoq uzilishi, vaqt tugashi yoki 5xx — foydalanuvchining
 * aybi emas: token saqlanadi, aks holda liftda F5 bosgan kuryer parolni
 * qaytadan terardi (9w5Fq94s). 429 (so'rov cheklovi) ham shu qatorda —
 * fix3 RBAC-11 / C10.
 */
const shouldKeepSessionOnError = (error: unknown) => isTransientAuthFailure(error);

/** Server javob bergan vaqtinchalik xatodan (429/5xx) keyin bootstrap qayta urinishi. */
export const AUTH_REINIT_DELAY_MS = 30_000;
let reinitTimer: ReturnType<typeof setTimeout> | null = null;

const keepSessionWhileOffline = (error: unknown) => {
  // Profil kelmadi — oxirgi ma'lum rol bilan ilova ochiladi, so'rovlar tarmoq
  // qaytgach (refetchOnReconnect) o'zi tiklanadi, profil ham qayta olinadi.
  // Tab identifikatori yo'q (cookie bilan tiklangan yangi tab) — token'dagi rol/id (h0AM0kDL).
  const stored = tokenStorage.getAuthIdentity();
  const fromToken = stored.role ? null : tokenStorage.getTokenIdentity();
  const id = stored.id ?? fromToken?.id;
  const role = stored.role ?? fromToken?.role;
  if (role) store.dispatch(setRole(role));
  if (id) store.dispatch(setId(id));
  // Sabab (internet / server) — xabardan oldin (`classifyNetworkFailure`; interceptor allaqachon aniqlagan bo'lsa — darhol).
  if (axios.isAxiosError(error)) void classifyNetworkFailure(error).then(() => emitNetworkError(error));
  if (typeof window === "undefined") return;

  if (isNetworkFailure(error)) {
    // Aloqa qaytdi: brauzer `online` yoki (Wi-Fi bor, internet yo'q holatida `online` kelmaydi) uzilishdan keyingi
    // birinchi javob — `elchi:network-restored` (G6F68ti6, 3/10-bandlar). Qaysi biri oldin kelsa, bir marta; profil
    // orqa fonda olinadi — ilova yuklanish ekrani ostiga yashirilmaydi (rol tiklangan, sahifa ishlab turibdi).
    const retry = () => {
      window.removeEventListener("online", retry);
      window.removeEventListener(NETWORK_RESTORED_EVENT, retry);
      void initAuth({ background: true });
    };
    window.addEventListener("online", retry);
    window.addEventListener(NETWORK_RESTORED_EVENT, retry);
    return;
  }

  // 429/5xx — "online" hodisasi kelmaydi (tarmoq bor). Bitta kechiktirilgan
  // qayta urinish: cheklov oynasi o'tgach profil o'zi tiklanadi.
  if (reinitTimer) clearTimeout(reinitTimer);
  reinitTimer = setTimeout(() => {
    reinitTimer = null;
    void initAuth({ background: true });
  }, AUTH_REINIT_DELAY_MS);
};

/*
 * SESSIYANI TIKLASH — SEKIN INTERNET (2026-11-07). Yangi tab / PWA ochilishida token yo'q (sessionStorage — tabga
 * xos), sessiya refresh cookie bilan tiklanadi. Sovuq ulanishda (DNS + TLS + CORS preflight) EDGE / 3G da birgina
 * shu ~15 s — ilgari 15 s vaqt chegarasi bilan so'rov yiqilar, foydalanuvchi jim kirish sahifasiga tushar, «/»
 * belgisi, til va mavzu sozlamalari ham o'chirilardi. Endi (BeePost kabi taslim bo'lmaydi):
 *   - urinish 45 s kutadi; 15 s dan oshsa yuklanish ekrani «Internet sekin — qayta urinilmoqda» ekraniga almashadi
 *     (so'rov bekor qilinmaydi);
 *   - tarmoq xatosi / vaqt tugashi — 2 s, 5 s, 10 s, so'ng har 10 s qayta (`online` bo'lsa darhol); 429 / 5xx —
 *     `AUTH_REINIT_DELAY_MS` (30 s). Har tashqi urinish — BITTA `POST auth/refresh` (gateway cheklovi 60/daq/IP;
 *     refresh token aylantirilmaydi — takrorlash xavfsiz);
 *   - hech narsa o'chirilmaydi (cookie holati noma'lum); faqat 401/403 / buzilgan javob — jim, kirish sahifasi;
 *   - ekranda «Qayta urinish» (kutish paytida darhol) va «Kirish sahifasiga o'tish» (qayta urinishlar to'xtaydi).
 */
/** Tiklash so'rovi vaqti — kirish (`LOGIN_TIMEOUT_MS`) bilan bir xil. */
export const RESTORE_REFRESH_TIMEOUT_MS = 45_000;
/** 1-urinish shundan uzoq cho'zilsa — «Internet sekin» ekrani (so'rov davom etadi). */
export const RESTORE_SLOW_HINT_MS = 15_000;
/** Tarmoq xatosidan keyingi kutish; oxirgisi cheksiz takrorlanadi. 429 / 5xx — `AUTH_REINIT_DELAY_MS`. */
export const RESTORE_RETRY_DELAYS_MS = [2_000, 5_000, 10_000];
const RESTORE_RETRY_JITTER_MS = 500;

let restoreFailures = 0;
/** «Kirish sahifasiga o'tish», kirish, chiqish — +1: ketayotgan urinish natijasi endi ekran va taymer qo'ymaydi. */
let restoreGeneration = 0;
let restoreTimer: ReturnType<typeof setTimeout> | null = null;
let restoreSlowTimer: ReturnType<typeof setTimeout> | null = null;
let restoreWake: (() => void) | null = null;

const clearRestoreTimers = () => {
  if (restoreTimer) clearTimeout(restoreTimer);
  if (restoreSlowTimer) clearTimeout(restoreSlowTimer);
  restoreTimer = null;
  restoreSlowTimer = null;
  if (restoreWake && typeof window !== "undefined")
    window.removeEventListener("online", restoreWake);
  restoreWake = null;
};

const stopSessionRestore = (abandon = false) => {
  if (abandon) restoreGeneration += 1;
  clearRestoreTimers();
  restoreFailures = 0;
  if (store.getState().user.sessionRestore) store.dispatch(setSessionRestore(null));
};

const beginRestoreAttempt = (generation: number) => {
  const current = store.getState().user.sessionRestore;
  if (current) {
    store.dispatch(setSessionRestore({ ...current, phase: "retrying" }));
    return;
  }
  restoreSlowTimer = setTimeout(() => {
    restoreSlowTimer = null;
    if (generation === restoreGeneration)
      store.dispatch(setSessionRestore({ phase: "slow", reason: "network" }));
  }, RESTORE_SLOW_HINT_MS);
};

const scheduleSessionRestore = (error: unknown) => {
  const reason = isNetworkFailure(error) ? "network" : "server";
  const delay =
    reason === "network"
      ? RESTORE_RETRY_DELAYS_MS[Math.min(restoreFailures, RESTORE_RETRY_DELAYS_MS.length - 1)]
      : AUTH_REINIT_DELAY_MS;
  restoreFailures += 1;
  store.dispatch(setSessionRestore({ phase: "waiting", reason }));
  const generation = restoreGeneration;
  const wake = () => {
    clearRestoreTimers();
    // Rejalagan ishga tushish hali tugamagan bo'lishi mumkin (`finally` tarjimalarni kutmoqda) — `initAuth` o'sha
    // va'dani qaytarardi va qayta urinish zanjiri uzilib, ekran abadiy «kutish» da qolardi: avval u tugaydi.
    // Shu kutish orasida «Kirish sahifasiga o'tish» / kirish / chiqish bo'lsa — navbatdagi urinish bekor: aks holda
    // `/login` da ishga tushib, tiklash muvaffaqiyatsiz bo'lsa til, mavzu va sessiya belgisini o'chirardi.
    void (initPromise ?? Promise.resolve()).then(() => {
      if (generation === restoreGeneration) void initAuth();
    });
  };
  restoreWake = wake;
  window.addEventListener("online", wake);
  restoreTimer = setTimeout(wake, delay + Math.floor(Math.random() * RESTORE_RETRY_JITTER_MS));
};

/** «Qayta urinish»: kutish paytida — darhol; urinish ketayotgan bo'lsa — hech narsa. */
export const retrySessionRestoreNow = () => {
  restoreWake?.();
};

/**
 * «Kirish sahifasiga o'tish»: qayta urinishlar to'xtaydi, kirish formasi ochiladi. Ketayotgan so'rov baribir
 * muvaffaqiyatli kelsa — sessiya jim tiklanadi (`/login` → «/», «/» dan kelgan fon tiklash kabi); shu orada kirish
 * boshlangan bo'lsa — kirish ustun (`abandonIf`).
 */
export const abandonSessionRestore = () => {
  stopSessionRestore(true);
  store.dispatch(setAppInitializing(false));
};

/** Testlar uchun: taymerlar, `online` tinglovchisi va hisoblagich — boshlang'ich holatga. */
export const resetSessionRestoreForTests = () => stopSessionRestore(true);

/**
 * POST /auth/refresh qayta urinishlari (fix3 RBAC-11 / C10): 429 yoki 5xx
 * kelsa 1 s, 3 s, 7 s (+ tasodifiy 0–0.5 s) kutib, KO'PI BILAN 3 marta qayta
 * so'raladi. Tasodifiy qo'shimcha — bitta NAT ortidagi qurilmalar bir xil
 * soniyada qayta urinmasligi uchun. 429 so'rov cheklovchida, handlerdan OLDIN
 * qaytadi, shuning uchun qayta yuborish xavfsiz.
 *
 * Javobsiz xato (uzilish, vaqt tugashi) sukut bo'yicha qayta urinilmaydi — u baribir vaqtinchalik hisoblanadi.
 * Sessiya ichidagi yangilash (`retryNetwork`, 2026-12-07 sekin tarmoq tahlili 3-sabab) uni ham shu oraliqlar
 * bilan qayta so'raydi: refresh token aylantirilmaydi, takror POST xavfsiz. Aks holda soatiga bir marta bitta
 * uzilish ekrandagi hamma so'rovni birga yiqitardi. Vaqt tugashi (har biri 15 s) ko'pi bilan bir marta qayta
 * urinadi; brauzer oflayn bo'lsa avval `online` `REFRESH_ONLINE_WAIT_MS` gacha kutiladi, oraliqdagi kutish esa
 * `online` hodisasida darhol tugaydi.
 */
export const REFRESH_RETRY_DELAYS_MS = [1_000, 3_000, 7_000];
export const REFRESH_ONLINE_WAIT_MS = 20_000;

/**
 * Sessiya qurilmasi sarlavhalari (Elchi Pochta #3): `X-Device-Id` (shu brauzer) va `X-Device-Name` (aniq nom —
 * «Samsung SM-A515F · Android 13 · Chrome 155»; saqlangan yoki User-Agent'dan, so'rov uni kutmaydi).
 */
const deviceHeaders = (): Record<string, string> => ({ ...deviceIdHeaders(), ...deviceNameHeaders() });
const REFRESH_RETRY_JITTER_MS = 500;

const isRetryableRefreshError = (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.response) return false;
  const status = error.response.status;
  return status === 429 || status >= 500;
};

/** Javob umuman kelmadi (uzilish yoki vaqt tugashi; bekor qilish emas). */
const isRefreshNoResponse = (error: unknown) =>
  axios.isAxiosError(error) && !error.response && error.code !== "ERR_CANCELED";

const isRefreshTimeout = (error: unknown) =>
  axios.isAxiosError(error) && (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT");

/** Brauzer oflayn bo'lsa — `online` hodisasini (yoki chegarani) kutadi. */
const waitUntilOnline = (ms: number) =>
  new Promise<void>((resolve) => {
    if (typeof window === "undefined" || typeof navigator === "undefined" || navigator.onLine !== false) {
      return resolve();
    }
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
  });

/** `ms` kutadi; shu orada brauzer `online` bo'lsa (aloqa qaytdi) — darhol qaytadi. */
const waitOrOnline = (ms: number) =>
  new Promise<void>((resolve) => {
    if (typeof window === "undefined") {
      setTimeout(resolve, ms);
      return;
    }
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener("online", done);
  });

type RefreshRequestOptions = {
  /** So'rov vaqti (sukut — `AUTH_TIMEOUT_MS`); faqat berilganda yuboriladi. */
  timeout?: number;
  /** 429 / 5xx dagi ichki qayta urinishlar (sukut — `REFRESH_RETRY_DELAYS_MS`). */
  retryDelays?: readonly number[];
  /** Javobsiz xato ham shu oraliqlar bilan qayta so'raladi (sessiya ichidagi yangilash; vaqt tugashi — 1 marta). */
  retryNetwork?: boolean;
};

const postRefreshWithRetry = async ({
  timeout,
  retryDelays = REFRESH_RETRY_DELAYS_MS,
  retryNetwork = false,
}: RefreshRequestOptions = {}) => {
  let timeoutRetried = false;
  for (let attempt = 0; ; attempt += 1) {
    try {
      // `X-Device-Id` / `X-Device-Name` — sessiya qurilmasi (deploy'dan oldingi sessiya birinchi refresh'da shu
      // bilan yoziladi; nom o'zgarsa — yangilanadi).
      return await authClient.post<RefreshResponse>(
        API_ENDPOINTS.AUTH.REFRESH,
        {},
        timeout ? { headers: deviceHeaders(), timeout } : { headers: deviceHeaders() },
      );
    } catch (error) {
      const network = retryNetwork && isRefreshNoResponse(error) && !(isRefreshTimeout(error) && timeoutRetried);
      if (!(isRetryableRefreshError(error) || network) || attempt >= retryDelays.length) throw error;
      const delay = retryDelays[attempt] + Math.floor(Math.random() * REFRESH_RETRY_JITTER_MS);
      if (network) {
        if (isRefreshTimeout(error)) timeoutRetried = true;
        await waitUntilOnline(REFRESH_ONLINE_WAIT_MS);
        // Aloqa qaytdi (`online`) — 3–7 s kutib o'tirmasdan darhol qayta so'raladi.
        await waitOrOnline(delay);
      } else {
        await wait(delay);
      }
    }
  }
};

/**
 * `beforeSignedIn` — sessiya tiklandi, `loginSuccess` dan (kirgan holat) BIR LAHZA OLDIN: fon tiklashda yuklanish
 * holati shu yerda yoqiladi, aks holda kirish sahifasi tarjimalar kelmasdan «/» ga o'tib ketardi.
 * `abandonIf` — javob kelganda `true` bo'lsa javob tashlanadi (masalan tiklash paytida kirish boshlandi).
 */
export const refreshAccessToken = async (
  options: RefreshRequestOptions & { beforeSignedIn?: () => void; abandonIf?: () => boolean } = {},
) => {
  const epochAtStart = getLoginEpoch();
  const response = await postRefreshWithRetry(options);
  // Javob kelguncha qayta kirildi — bu eski sessiya (eski cookie) tokeni: yangi sessiyaning ustiga yozilmaydi.
  if (getLoginEpoch() !== epochAtStart || options.abandonIf?.()) throw supersededRefreshError();
  const nextAccessToken = response.data?.accessToken;

  if (!nextAccessToken) {
    throw new Error("Refresh response does not include accessToken");
  }

  if (!tokenStorage.tokenMatchesCurrentSession(nextAccessToken)) {
    throw new Error("Refreshed token belongs to another browser tab session");
  }

  tokenStorage.setAccessToken(nextAccessToken);
  persistSessionMetadata(response.data);
  // NDmZMzCP: `must_change_password` — «Yangi parol o'rnating» oynasi (parol almashgach refresh `false` beradi).
  syncPasswordChangeFlag(response.data);
  options.beforeSignedIn?.();
  store.dispatch(loginSuccess({ accessToken: nextAccessToken }));

  return nextAccessToken;
};

/**
 * POST /auth/login qayta urinishi (h0AM0kDL): FAQAT darhol uzilishda (`ERR_NETWORK` — so'rov serverga yetmadi:
 * Wi-Fi ↔ mobil almashuvi, tunnel/Cloudflare uzilishi) bir marta, 400–800 ms dan keyin. Vaqt tugashi
 * (`ECONNABORTED`, `LOGIN_TIMEOUT_MS`) qayta urinilmaydi — foydalanuvchi yana shuncha kutib qolmasin; server javobi
 * (4xx/5xx) ham.
 */
export const LOGIN_RETRY_DELAY_MS = 400;
export const LOGIN_RETRY_JITTER_MS = 400;

const isImmediateNetworkError = (error: unknown) =>
  axios.isAxiosError(error) && !error.response && error.code === "ERR_NETWORK";

/**
 * POST auth/login vaqt chegarasi — umumiy 15 s emas. Sekin (3G/EDGE) internetda login — ko'pincha API ga birinchi
 * so'rov: DNS + TCP + TLS + CORS preflight yolg'iz ~15 s oladi (o'lchangan), to'g'ri parol ham «Server javob
 * bermadi» bilan qaytardi (server esa kirishni qabul qilgan bo'lardi). Kutish paytida forma yuklash ekrani ostida.
 */
export const LOGIN_TIMEOUT_MS = 45_000;

const postLoginWithRetry = async (credentials: LoginCredentials) => {
  // Elchi Pochta #3: `X-Device-Id` sessiyani shu brauzerga bog'laydi (shu qurilmadagi ochiq sessiya qayta
  // ishlatiladi), `X-Device-Name` — ro'yxatdagi aniq qurilma nomi.
  const send = () =>
    authClient.post<LoginResponse>(API_ENDPOINTS.AUTH.LOGIN, credentials, {
      headers: deviceHeaders(),
      timeout: LOGIN_TIMEOUT_MS,
    });
  try {
    return await send();
  } catch (error) {
    if (!isImmediateNetworkError(error)) throw error;
    await wait(LOGIN_RETRY_DELAY_MS + Math.floor(Math.random() * LOGIN_RETRY_JITTER_MS));
    return send();
  }
};

/**
 * Kirishdan keyin profil kelmasa (tarmoq / 429 / 5xx) — profil FONDA qayta so'raladi (h0AM0kDL): shu oraliqlar
 * bilan, internet qaytsa darhol. Bootstrap yuklash ekrani (`appInitializing`) qayta yoqilmaydi.
 */
export const PROFILE_BACKGROUND_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];

const loadProfileInBackground = () => {
  if (typeof window === "undefined") return;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    window.removeEventListener("online", run);
  };
  function run() {
    if (timer) clearTimeout(timer);
    timer = null;
    // Chiqildi yoki boshqa foydalanuvchi kirdi — to'xtaydi.
    if (!tokenStorage.getAccessToken()) return stop();
    fetchMyProfile()
      .then(stop)
      .catch((error: unknown) => {
        if (!isTransientAuthFailure(error) || attempt >= PROFILE_BACKGROUND_DELAYS_MS.length) return stop();
        timer = setTimeout(run, PROFILE_BACKGROUND_DELAYS_MS[attempt++]);
      });
  }
  window.addEventListener("online", run);
  timer = setTimeout(run, PROFILE_BACKGROUND_DELAYS_MS[attempt++]);
};

/**
 * Server login'ni QABUL QILGAN, lekin profil kelmadi (javobsiz yoki 429/5xx) — kirish bekor qilinmaydi
 * (h0AM0kDL): rol va id token'dan olinadi, profil fonda so'raladi. Token'da rol bo'lmasa — `false` (eski oqim).
 */
const keepLoginWithoutProfile = (accessToken: string) => {
  const identity = tokenStorage.getTokenIdentity(accessToken);
  if (!identity?.role) return false;
  tokenStorage.setAuthIdentity(identity);
  store.dispatch(setRole(identity.role));
  if (identity.id) store.dispatch(setId(identity.id));
  loadProfileInBackground();
  return true;
};

/**
 * Server parolni QABUL QILGAN, lekin keyingi profil so'rovi rad etilgan xatolar. Bu parol xatosi EMAS — `LoginForm`
 * ularga «Parol noto'g'ri» demaydi (ilgari profil 401 ham to'g'ri parolga «Parol noto'g'ri yoki foydalanuvchi
 * topilmadi» chiqarardi).
 */
const loginProfileStageErrors = new WeakSet<object>();

const markLoginProfileStage = (error: unknown) => {
  if (error && typeof error === "object") loginProfileStageErrors.add(error);
  return error;
};

export const isLoginProfileStageError = (error: unknown): boolean =>
  Boolean(error && typeof error === "object" && loginProfileStageErrors.has(error));

const isUnauthorized = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 401;

/**
 * Yangi kirish — oldingi sessiya nomidan olingan (yoki hali olinayotgan) so'rovlar keshi tashlanadi. Odatda `/login`
 * ga sahifa qayta yuklanib kelinadi (kesh bo'sh), lekin sekin tarmoqda eski sessiyaning chiqishi tugamay qayta
 * kirilsa sahifa qayta yuklanmaydi (`logoutAndRedirect`): boshqa xodim kirgan bo'lsa ham oldingisining ro'yxatlari
 * ko'rinmasin. Login o'z profilini eski tokenning osilgan `['user','profile']` so'rovidan ham olmaydi (u 401
 * qaytarib, to'g'ri parolga «Parol noto'g'ri» chiqarardi).
 */
const dropPreviousSessionQueries = async () => {
  if (!profileCache) return;
  await profileCache.cancelQueries();
  profileCache.removeQueries();
};

const postLoginAndStore = async (credentials: LoginCredentials) => {
  const response = await postLoginWithRetry(credentials);
  const accessToken = response.data?.accessToken;

  if (!accessToken) {
    throw new Error("Login response does not include accessToken");
  }

  await dropPreviousSessionQueries();
  bumpLoginEpoch();
  clearLogoutSkipRefresh();
  tokenStorage.setAccessToken(accessToken);
  persistSessionMetadata(response.data);
  syncPasswordChangeFlag(response.data);
  store.dispatch(loginSuccess({ accessToken }));
  return accessToken;
};

/** Profil (tarmoq / 429 / 5xx da — token'dagi rol bilan kirish saqlanadi, profil fonda); kelmasa — `null`. */
const fetchLoginProfile = async (accessToken: string) => {
  try {
    return await fetchMyProfileWithRetry(accessToken);
  } catch (error) {
    if (isTransientAuthFailure(error) && keepLoginWithoutProfile(accessToken)) return null;
    throw error;
  }
};

export const login = async (credentials: LoginCredentials) => {
  // Shu paytgacha boshlangan eski sessiya ishi (chiqish, bootstrap) endi yangi sessiyaga tegmaydi (`loginEpoch.ts`).
  noteLoginAttempt();
  stopSessionRestore(true);
  // Kirishdan keyingi sahifalar tarjimasi — so'rov bilan parallel (to'g'ridan-to'g'ri `/login` da kechiktirilgan,
  // `src/i18n.ts`). Yuklanmasa kirish to'xtamaydi: kerakli nomlar fazosi chizilishda qayta so'raladi.
  const appLocales = loadAppLocales().catch(() => undefined);
  try {
    let accessToken = await postLoginAndStore(credentials);

    let user: AuthenticatedUser | null = null;
    try {
      user = await fetchLoginProfile(accessToken);
    } catch (error) {
      // Tarmoq / 429 / 5xx va token'da rol yo'q — eski oqim: shu xato (forma «Internet aloqasi yo'q» va h.k.).
      if (isTransientAuthFailure(error)) throw error;
      if (!isUnauthorized(error)) throw markLoginProfileStage(error);
      // Kirish qabul qilindi, lekin sessiya darhol rad etildi (401: masalan shu brauzerning boshqa tabidagi kechikkan
      // «Chiqish» qayta ishlatilgan qurilma sessiyasini yopdi) — BIR marta qayta kiriladi: server yangi sessiya ochadi.
      accessToken = await postLoginAndStore(credentials);
      try {
        user = await fetchLoginProfile(accessToken);
      } catch (retryError) {
        throw isTransientAuthFailure(retryError) ? retryError : markLoginProfileStage(retryError);
      }
    }
    await appLocales;
    store.dispatch(setAppInitializing(false));

    return { accessToken, user };
  } catch (error) {
    resetClientAuthState();
    store.dispatch(setAppInitializing(false));
    throw error;
  }
};

type BeforeLogoutHook = (accessToken: string | null) => Promise<unknown>;

const beforeLogoutHooks = new Set<BeforeLogoutHook>();
/** Hooklar logout'ni shundan ortiq ushlab turmaydi. */
export const BEFORE_LOGOUT_TIMEOUT_MS = 4_000;

/**
 * Token BEKOR QILINISHIDAN OLDIN bajariladigan ish (masalan push obunasini
 * serverdan o'chirish — keyin so'rov 401 olardi va umumiy qurilmada keyingi
 * odam avvalgisining xabarlarini olardi). Xatolar yutiladi, kutish cheklangan.
 */
export const registerBeforeLogout = (hook: BeforeLogoutHook) => {
  beforeLogoutHooks.add(hook);
  return () => {
    beforeLogoutHooks.delete(hook);
  };
};

const runBeforeLogoutHooks = async (accessToken: string | null, timeoutMs = BEFORE_LOGOUT_TIMEOUT_MS) => {
  if (!beforeLogoutHooks.size) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled([...beforeLogoutHooks].map((hook) => hook(accessToken))),
    new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  if (timer) clearTimeout(timer);
};

/**
 * Shu tab o'zi chiqyapti (`logout()` — «Chiqish», sessiya tugadi). Shu payt jonli kanaldan kelgan
 * `auth:session_revoked` (masalan shu tabning `POST auth/logout` i sessiyani yopgani haqida) e'tiborsiz qoladi —
 * aks holda o'z chiqishi «boshqa qurilmadan yopildi» deb ko'rinardi.
 */
let logoutsInFlight = 0;

/** Boshqa qurilmadan yopilgan sessiya uchun majburiy chiqish (bitta; hodisa va ulanish xatosi birga kelsa ham). */
let revokedLogout: Promise<void> | null = null;

/** `logoutRevokedSession` dagi hooklar (push obunasini qurilmadan o'chirish) chegarasi — chiqish kechikmasin. */
export const REVOKED_LOGOUT_HOOKS_TIMEOUT_MS = 1_500;

/**
 * Chiqish. `true` — chiqish davomida kirish boshlandi yoki tugadi (`loginEpoch.ts`): yangi sessiya tegilmaydi, holat
 * tozalanmaydi (sekin tarmoqda eski sessiyaning chiqishi foydalanuvchi qayta kirayotganda tugashi mumkin; kirish
 * muvaffaqiyatsiz bo'lsa holatni `login()` o'zi tozalaydi).
 */
export const logout = async (): Promise<boolean> => {
  const logins = markLogins();
  let superseded = false;
  logoutsInFlight += 1;
  markLogoutSkipRefresh();
  stopSessionRestore(true);
  if (reinitTimer) {
    clearTimeout(reinitTimer);
    reinitTimer = null;
  }
  const accessToken = tokenStorage.getAccessToken();
  await runBeforeLogoutHooks(accessToken);

  try {
    await authClient.post(API_ENDPOINTS.AUTH.LOGOUT, {}, {
      headers: accessToken
        ? {
            Authorization: `Bearer ${accessToken}`,
          }
        : undefined,
    });
  } catch {
    // Backend logout endpoint may be unavailable in some environments.
  } finally {
    superseded = loginHappenedSince(logins);
    if (!superseded) {
      resetClientAuthState();
      store.dispatch(setAppInitializing(false));
    }
    logoutsInFlight = Math.max(0, logoutsInFlight - 1);
  }
  return superseded;
};

/** Chiqish sababi: `sessionExpired` — login sahifasida «Sessiya tugadi» ekrani (`common-session-expired`). */
export type LogoutReason = "sessionExpired";

export type LogoutAndRedirectOptions = {
  reason?: LogoutReason;
  /** `sessionExpired`: server sessiyani «Session revoked» deb rad etdi (boshqa qurilmadan yopilgan). */
  revoked?: boolean;
};

/**
 * «Sessiya tugadi» xabarini qoldiradi — `logout()` metama'lumotni tozalashidan OLDIN (tugagan vaqt shundan).
 * Refresh token muddati hali o'tmagan bo'lsa (server sessiyani oldinroq rad etdi) — hozirgi vaqt.
 * `passwordChanged` ustun: parol o'zgargach chiqarilgan foydalanuvchiga o'sha sabab ko'rinadi.
 */
const rememberSessionExpired = (revoked = false, revokedReason: RevokedReason | null = null) => {
  const existing = peekLoginNoticeDetails();
  if (existing?.notice === "passwordChanged") return;
  const now = Date.now();
  const { refreshTokenExpiresAt } = tokenStorage.getSessionMetadata();
  const at = refreshTokenExpiresAt && refreshTokenExpiresAt <= now ? refreshTokenExpiresAt : now;
  // Bir vaqtdagi bir nechta chaqiruv (parallel so'rovlar): `logout()` metama'lumotni tozalagach kelgani
  // birinchisi yozgan haqiqiy tugash vaqtini «hozir» bilan almashtirmasin — eng erta vaqt qoladi.
  if (
    existing?.notice === "sessionExpired" &&
    existing.at &&
    existing.at <= at &&
    (existing.revoked || !revoked) &&
    (!revokedReason || existing.revokedReason === revokedReason)
  ) {
    return;
  }
  const earliest = existing?.notice === "sessionExpired" && existing.at && existing.at <= at ? existing.at : at;
  rememberLoginNotice("sessionExpired", {
    at: earliest,
    revoked: revoked || existing?.revoked === true,
    revokedReason: revokedReason ?? existing?.revokedReason ?? null,
  });
};

/**
 * Chiqish va `/login` ga o'tish. `reason` ixtiyoriy — mavjud chaqiruvchilar o'zgarmaydi.
 *   - `{ reason: "sessionExpired" }` — sessiya tugadi (taymer, token yangilanmadi): login sahifasida «Sessiya
 *     tugadi» ekrani;
 *   - sababsiz (profil menyusidagi «Chiqish», parol o'zgargach) — oddiy kirish formasi; qolib ketgan «Sessiya
 *     tugadi» xabari o'chiriladi, `passwordChanged` saqlanadi.
 * Xabar sahifa qayta yuklanguncha o'chirilmaydi (`holdLoginNoticeUntilReload`).
 */
export const logoutAndRedirect = async (options: LogoutAndRedirectOptions = {}) => {
  // Sessiya jonli kanal orqali allaqachon yopildi (`logoutRevokedSession`) — o'sha chiqish kutiladi: yopilgan
  // sessiya uchun `POST auth/logout` (yana 401) va ikkinchi yo'naltirish yo'q.
  if (revokedLogout) return revokedLogout;
  if (options?.reason === "sessionExpired") {
    rememberSessionExpired(options.revoked === true);
  } else if (peekLoginNotice() === "sessionExpired") {
    clearLoginNotice();
  }
  // `logout()` holatni tozalagach React `/login` ga o'zi o'tadi; kirish sahifasi xabarni o'qib o'chirib qo'ysa,
  // `location.replace` dan keyingi yangi hujjat sababni ko'rmasdi — xabar qayta yuklanguncha ushlab turiladi.
  holdLoginNoticeUntilReload();
  if (await logout()) {
    // Chiqish tugaguncha foydalanuvchi qayta kirib bo'ldi — u tizimda qoladi: `/login` ga qaytarilmaydi, eskirgan
    // «Sessiya tugadi» xabari o'chiriladi.
    releaseLoginNoticeHold();
    clearLoginNotice();
    return;
  }
  window.location.replace("/login");
};

/**
 * Sessiya BOSHQA qurilmadan yopildi (Elchi Pochta #3: «Chiqarish», «Boshqa barcha qurilmalardan chiqish», parol
 * almashishi, admin parolni tiklashi, shu brauzerning boshqa tabida «Chiqish») — jonli kanal `auth:session_revoked`
 * (yoki yopilgan sessiya tokeni bilan ulanish rad etildi). Qurilma joyida chiqadi, keyingi HTTP so'rovni kutmaydi:
 *   - `POST auth/logout` YO'Q (sessiya serverda allaqachon yopilgan — ortiqcha 401 va aylanma bo'lmasin);
 *   - xabar — «Sessiya tugadi» ekrani, sababi bilan (`revoked`; `password_changed` — «Parol almashtirildi»);
 *     xabar sahifa qayta yuklanguncha o'chirilmaydi (`holdLoginNoticeUntilReload`);
 *   - token, sessiya metama'lumoti, rol tozalanadi (React o'zi `/login` ga o'tadi, socket uziladi), so'ng push
 *     obunasi qurilmadan o'chiriladi (hooklar `null` token bilan — serverga so'rov yo'q, ko'pi bilan 1,5 s) va
 *     `location.replace("/login")` — so'rovlar keshi va modul holati ham tozalanadi; qayta yuklangach token
 *     yangilanmaydi (`markLogoutSkipRefresh`).
 * Bir marta: takroriy chaqiruv o'sha va'dani qaytaradi; shu tab o'zi chiqayotgan bo'lsa (`logout()`) — `null`
 * (hodisa e'tiborsiz).
 */
export const logoutRevokedSession = (reason: RevokedReason | null = null): Promise<void> | null => {
  if (revokedLogout) return revokedLogout;
  if (logoutsInFlight > 0) return null;

  revokedLogout = (async () => {
    markLogoutSkipRefresh();
    stopSessionRestore(true);
    if (reinitTimer) {
      clearTimeout(reinitTimer);
      reinitTimer = null;
    }
    rememberSessionExpired(true, reason);
    holdLoginNoticeUntilReload();
    resetClientAuthState();
    store.dispatch(setAppInitializing(false));
    await runBeforeLogoutHooks(null, REVOKED_LOGOUT_HOOKS_TIMEOUT_MS);
    window.location.replace("/login");
  })();
  return revokedLogout;
};

/** Testlar uchun: modul holati (majburiy chiqish, xabarni ushlash) boshlang'ich holatga. */
export const resetRevokedLogoutForTests = () => {
  revokedLogout = null;
  logoutsInFlight = 0;
  resetLoginNoticeHoldForTests();
};

/**
 * Token yo'q ochilishda refresh cookie bilan tiklash (h0AM0kDL) — `/login` (foydalanuvchi ataylab kirish
 * sahifasini ochgan: boshqa hisob bilan kirishi mumkin) va Telegram Mini App (`/tg/…` — o'z `init_data`
 * kirishi bor) dan TASHQARI. Chiqishdan keyingi 10 s (`elchi_skip_refresh_once`) yuqorida alohida tekshiriladi.
 */
const shouldRestoreSessionFromCookie = () => {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return path !== "/login" && path !== "/tg" && !path.startsWith("/tg/");
};

export type InitAuthOptions = {
  /**
   * Aloqa qaytgandan keyingi qayta urinish (G6F68ti6, 10-band): rol saqlangan bo'lsa yuklanish ekrani
   * (`setAppInitializing`) ko'rsatilmaydi — foydalanuvchi ochiq sahifada ishlashda davom etadi.
   */
  background?: boolean;
};

export const initAuth = async (options: InitAuthOptions = {}) => {
  if (initPromise) {
    return initPromise;
  }
  const showLoader = () => {
    if (options.background && store.getState().role.role) return;
    store.dispatch(setAppInitializing(true));
  };

  initPromise = (async () => {
    // Kutilayotgan tiklash urinishi (taymer / `online`) — shu ishga tushish bilan almashadi, ikki marta ketmaydi.
    clearRestoreTimers();
    // Bootstrap davomida foydalanuvchi /login da qayta kirsa (sekin internetda fon tiklash hali tugamagan) — bootstrap
    // yangi sessiyani tozalamaydi va kirish yuklash ekranini o'chirmaydi: holatni kirish o'zi boshqaradi.
    const logins = markLogins();
    const resetUnlessLoggedIn = () => {
      if (!loginHappenedSince(logins)) resetClientAuthState();
    };
    /** Tiklash vaqtincha yiqildi va qayta urinish rejalandi — «Internet sekin» ekrani qoladi. */
    let restorePending = false;
    // Sessiyali ochilish: tarjimalarning qolgan qismi ham chizishdan oldin (to'g'ridan-to'g'ri `/login` da ham —
    // undan `/` ga o'tiladi; `src/i18n.ts`, rzzxMItN). Yuklanmasa — chizishda qayta so'raladi.
    let appLocales: Promise<unknown> = Promise.resolve();
    const fromRoot = consumeRootRestore();
    try {
      if (shouldSkipRefreshAfterLogout()) {
        resetClientAuthState();
        return;
      }

      let accessToken = tokenStorage.getAccessToken();

      if (!accessToken) {
        // Yangi tab / telefon tashrifi (token sessionStorage'da — tabga xos): refresh cookie bilan sessiya
        // tiklanadi, har tashrifda qayta kirish talab qilinmaydi (h0AM0kDL). Cookie yo'q/yaroqsiz (401/403) —
        // jim, kirish sahifasi (xato xabarisiz). Tarmoq / vaqt / 429 / 5xx — hech narsa o'chirilmaydi, «Internet
        // sekin — qayta urinilmoqda» ekrani va qayta urinish (yuqoridagi SESSIYANI TIKLASH).
        // «/» dan `/login` ga o'tkazilgan (`index.html`) — xuddi shu tiklash FONDA: yuklanish ekranisiz, forma
        // ko'rinib turadi; tiklansa yuklanish ekrani va tarjimalar, so'ng kirish sahifasi «/» ga o'tkazadi. Fonda
        // yiqilsa — jim, qayta urinilmaydi (forma ochiq, foydalanuvchi o'zi kiradi).
        const silent = fromRoot && !shouldRestoreSessionFromCookie();
        if (!shouldRestoreSessionFromCookie() && !silent) {
          resetClientAuthState();
          return;
        }
        const generation = restoreGeneration;
        if (!silent) {
          showLoader();
          appLocales = loadAppLocales().catch(() => undefined);
          beginRestoreAttempt(generation);
        }
        try {
          accessToken = await refreshAccessToken({
            timeout: RESTORE_REFRESH_TIMEOUT_MS,
            // Qayta urinishda ichki 429/5xx takrori yo'q — har tashqi urinish bitta POST (gateway cheklovi).
            retryDelays: restoreFailures > 0 ? [] : REFRESH_RETRY_DELAYS_MS,
            // Tiklash kutilayotganda kirish boshlandi — kirish ustun, kech kelgan tiklash javobi tashlanadi.
            abandonIf: () => loginHappenedSince(logins),
            // «Kirish sahifasiga o'tish» dan keyin ham kelishi mumkin — yuklanish ekrani qaytadi (fon tiklash kabi).
            beforeSignedIn: () => {
              clearRestoreTimers();
              showLoader();
              appLocales = loadAppLocales().catch(() => undefined);
            },
          });
          stopSessionRestore();
        } catch (error) {
          clearRestoreTimers();
          if (loginHappenedSince(logins) || isRefreshSuperseded(error)) return;
          if (isTransientAuthFailure(error)) {
            // Cookie holati noma'lum — `elchi_had_session`, til, mavzu saqlanadi.
            if (!silent && generation === restoreGeneration) {
              scheduleSessionRestore(error);
              restorePending = true;
            }
            return;
          }
          stopSessionRestore();
          resetUnlessLoggedIn();
          return;
        }
      } else {
        showLoader();
        appLocales = loadAppLocales().catch(() => undefined);
      }

      const { accessTokenExpiresAt } = tokenStorage.getSessionMetadata();
      if (accessTokenExpiresAt && Date.now() >= accessTokenExpiresAt) {
        accessToken = await refreshAccessToken();
      }
      // aidsxJ2H: vaqtinchalik parol bilan sahifa yangilansa — bloklovchi oyna qayta ochiladi.
      syncPasswordChangeFromToken(accessToken);

      try {
        await fetchMyProfileWithRetry(accessToken);
      } catch (error) {
        // Profile bootstrap uses the interceptor-free auth client. If an older
        // session has no expiry metadata, recover once from a server-side 401
        // instead of discarding a still-valid refresh cookie.
        if (!axios.isAxiosError(error) || error.response?.status !== 401) {
          throw error;
        }

        accessToken = await refreshAccessToken();
        await fetchMyProfile(accessToken);
      }
    } catch (error) {
      if (loginHappenedSince(logins)) return;
      if (shouldKeepSessionOnError(error)) {
        keepSessionWhileOffline(error);
        return;
      }
      resetClientAuthState();
    } finally {
      await appLocales;
      if (!loginHappenedSince(logins) && !restorePending) store.dispatch(setAppInitializing(false));
      initPromise = null;
    }
  })();

  return initPromise;
};

export default {
  login,
  logout,
  logoutAndRedirect,
  initAuth,
  refreshAccessToken,
  fetchMyProfile,
};
