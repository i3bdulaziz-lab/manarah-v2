// تصنيف أخطاء المزوّدين إلى حالات مفهومة، ورسائل عربية موحّدة.
// لا يُعرض أي JSON خام للمستخدم؛ التفاصيل التقنية تُنقّى وتُختصر.
import type { ServiceState, ServiceStatus } from "./types";

export const STATE_TEXT: Record<ServiceState, string> = {
  ok: "متصل",
  partial: "البيانات متوفرة جزئيًا",
  loading: "جارٍ الاتصال بمصدر البيانات",
  empty: "لا توجد نتائج ضمن نطاق البحث",
  idle: "لم يتم التحقق بعد",
  offline: "تعذر الاتصال بالإنترنت",
  timeout: "انتهت مهلة الاتصال بمصدر البيانات",
  network: "تعذر الاتصال بمصدر البيانات",
  invalid_credentials: "مفتاح الخدمة غير صالح",
  unauthorized: "صلاحيات الوصول غير متاحة",
  unsupported: "الخدمة غير مدعومة بالإعداد الحالي",
  billing: "تتطلب الخدمة حساب فوترة — غير مفعّل",
  rate_limited: "تم تجاوز معدل الطلبات مؤقتًا",
  quota_exhausted: "تم بلوغ حد الاستخدام",
  outage: "الخدمة غير متاحة مؤقتًا",
  not_configured: "يتطلب إعداد الخدمة",
  unknown: "تعذر الاتصال بمصدر البيانات",
};

export type Tone = "ok" | "warn" | "bad" | "neutral" | "busy";
export const stateTone = (s: ServiceState): Tone =>
  s === "ok" ? "ok" : s === "partial" || s === "empty" || s === "rate_limited" ? "warn" : s === "loading" ? "busy" : s === "idle" ? "neutral" : "bad";

/** هل يجدي إعادة المحاولة لاحقًا تلقائيًا؟ */
export const isTransient = (s: ServiceState) => s === "timeout" || s === "network" || s === "outage" || s === "rate_limited";

export const now = () => new Date().toISOString();
export const status = (state: ServiceState, extra: Partial<ServiceStatus> = {}): ServiceStatus => ({ state, at: now(), ...extra });

/** ينقّي النص من المفاتيح والروابط ويختصره */
export function sanitize(text: string, max = 180): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[key]")
    .replace(/key=[^&\s"]+/gi, "key=[key]")
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/[{}"\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

interface GoogleErrorBody {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: { "@type"?: string; reason?: string; retryDelay?: string; violations?: { quotaId?: string; quotaMetric?: string }[] }[];
  };
}

/** يصنّف استجابة خطأ من واجهات Google (Places / Gemini / Routes) */
export function classifyGoogleError(httpStatus: number, bodyText: string, retryAfterHeader?: string | null): ServiceStatus {
  let body: GoogleErrorBody = {};
  try {
    body = JSON.parse(bodyText);
  } catch {}
  const err = body.error ?? {};
  const msg = err.message ?? bodyText ?? "";
  const reasons = (err.details ?? []).map((d) => d.reason ?? "").join(" ");
  const quotaIds = (err.details ?? []).flatMap((d) => d.violations ?? []).map((v) => `${v.quotaId ?? ""} ${v.quotaMetric ?? ""}`).join(" ");
  const retryDelay = (err.details ?? []).find((d) => d.retryDelay)?.retryDelay;
  const retryAfterSec = retryDelay ? parseFloat(retryDelay) : retryAfterHeader ? parseFloat(retryAfterHeader) : undefined;
  const code = `HTTP ${httpStatus}${err.status ? " " + err.status : ""}`;
  const detail = sanitize(`${reasons} ${msg}`);
  const all = `${reasons} ${msg} ${quotaIds}`;

  let state: ServiceState;
  if (/API_KEY_INVALID|API key not valid|API_KEY_EXPIRED/i.test(all)) state = "invalid_credentials";
  else if (/BILLING|billing/i.test(all)) state = "billing";
  else if (/SERVICE_DISABLED|has not been used|is disabled|API_KEY_SERVICE_BLOCKED|API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED|referer|referrer/i.test(all))
    state = httpStatus === 403 && /SERVICE_DISABLED|has not been used|is disabled/i.test(all) ? "not_configured" : "unauthorized";
  else if (httpStatus === 401 || httpStatus === 403) state = "unauthorized";
  else if (httpStatus === 429) state = /PerDay|per day|daily/i.test(all) ? "quota_exhausted" : "rate_limited";
  else if (httpStatus === 404) state = "unsupported";
  else if (httpStatus === 400) state = /not supported|unsupported|Unsupported/i.test(all) ? "unsupported" : "unknown";
  else if (httpStatus === 408 || httpStatus === 504) state = "timeout";
  else if (httpStatus >= 500) state = "outage";
  else state = "unknown";
  return status(state, { code, detail, retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined });
}

export function classifyFetchError(e: unknown): ServiceStatus {
  const name = (e as Error)?.name ?? "";
  if (name === "AbortError" || name === "TimeoutError") return status("timeout", { code: name });
  if (typeof navigator !== "undefined" && navigator.onLine === false) return status("offline");
  return status("network", { code: name || "FetchError", detail: sanitize(String((e as Error)?.message ?? e)) });
}

/** هل الخطأ ناتج عن نوع مكان غير مدعوم؟ (لإعادة المحاولة بالأنواع الأساسية) */
export const isInvalidTypeError = (s: ServiceStatus) =>
  (s.code ?? "").includes("INVALID_ARGUMENT") && /type/i.test(s.detail ?? "");
