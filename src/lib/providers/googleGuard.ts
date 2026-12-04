"use client";
// قاطع دائرة لطلبات Google من المتصفح: بعد بلوغ حد الاستخدام أو تجاوز المعدل أو خطأ صلاحيات،
// لا تُرسل أي طلبات Google أخرى حتى وقت الاستئناف — حتى بعد إعادة تحميل الصفحة.
// يُخزَّن في sessionStorage علم الإيقاف وسببه فقط (لا يُخزَّن أي محتوى من Google).
import { STATE_TEXT, status } from "../status";
import type { ServiceStatus } from "../types";

export type GoogleChannel = "google-browser" | "google-server";

interface Block {
  until: number;
  status: ServiceStatus;
}

const KEY = (c: GoogleChannel) => `manarah:block:${c}`;
const mem = new Map<GoogleChannel, Block>();

/** منتصف الليل التالي بتوقيت المحيط الهادئ — موعد تصفير الحصص اليومية في Google Cloud */
export function nextPacificMidnight(from = new Date()): number {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const parts = Object.fromEntries(fmt.formatToParts(from).map((p) => [p.type, p.value]));
  const secsIntoDay = (Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  return from.getTime() + (86400 - secsIntoDay) * 1000;
}

/** مدة الإيقاف حسب نوع الخطأ؛ null = لا إيقاف (خطأ عابر لا يستهلك الحصة) */
export function blockDuration(st: ServiceStatus, now = Date.now()): number | null {
  switch (st.state) {
    case "quota_exhausted":
      return nextPacificMidnight(new Date(now)) - now;
    case "rate_limited":
      return Math.max(60, Math.min(st.retryAfterSec ?? 300, 3600)) * 1000;
    case "invalid_credentials":
    case "unauthorized":
    case "billing":
    case "not_configured":
      return 60 * 60 * 1000; // خطأ إعداد: لا جدوى من التكرار — ساعة أو حتى يُصلَح الإعداد
    default:
      return null;
  }
}

export function noteGoogleFailure(c: GoogleChannel, st: ServiceStatus) {
  const ms = blockDuration(st);
  if (ms == null) return;
  const b = { until: Date.now() + ms, status: st };
  mem.set(c, b);
  try {
    sessionStorage.setItem(KEY(c), JSON.stringify(b));
  } catch {}
}

export function googleBlock(c: GoogleChannel): Block | null {
  let b = mem.get(c) ?? null;
  if (!b) {
    try {
      const raw = sessionStorage.getItem(KEY(c));
      if (raw) b = JSON.parse(raw) as Block;
    } catch {}
  }
  if (!b || b.until <= Date.now()) {
    clearGoogleBlock(c);
    return null;
  }
  mem.set(c, b);
  return b;
}

export function clearGoogleBlock(c: GoogleChannel) {
  mem.delete(c);
  try {
    sessionStorage.removeItem(KEY(c));
  } catch {}
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "2-digit", minute: "2-digit" });

/** حالة «تم التخطي» تشرح لماذا لم يُرسل الطلب ومتى يُستأنف */
export function skippedStatus(b: Block): ServiceStatus {
  return status(b.status.state, {
    code: `${b.status.code ?? b.status.state} — لم يُرسل أي طلب`,
    detail: `Google موقوف مؤقتًا بعد: ${STATE_TEXT[b.status.state]}. يُستأنف تلقائيًا الساعة ${hhmm(b.until)} بتوقيت جهازك.`,
    retryAfterSec: Math.round((b.until - Date.now()) / 1000),
  });
}
