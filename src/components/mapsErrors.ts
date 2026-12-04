"use client";

// Google Maps لا يرمي استثناءات عند أخطاء المفتاح؛ يطبعها في Console فقط
// (مثل: "Google Maps JavaScript API error: RefererNotAllowedMapError").
// هنا نلتقط هذه الرسائل ونعرضها في الواجهة بدل إخفائها.
import { useSyncExternalStore } from "react";

export interface MapsError {
  code: string;
  level: "error" | "warning";
  raw: string;
  /** خطأ يتعلق بـ Map ID / العلامات المتقدمة ⇒ ننتقل لوضع التوافق */
  mapIdIssue: boolean;
}

let captured: MapsError[] = [];
const listeners = new Set<() => void>();
let patched = false;

function record(level: "error" | "warn", args: unknown[]) {
  const text = args
    .map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : ""))
    .join(" ")
    .trim();
  if (!text) return;
  const m = text.match(/Google Maps JavaScript API (error|warning): ([A-Za-z]+)/);
  const mapIdIssue = /map ?id/i.test(text) && /(advanced|marker|valid|not found|invalid)/i.test(text);
  if (!m && !mapIdIssue) return;
  const code = m ? m[2] : "MapIdNotSupported";
  if (captured.some((c) => c.code === code)) return;
  captured = [
    ...captured,
    {
      code,
      level: m ? (m[1] === "error" ? "error" : "warning") : level === "error" ? "error" : "warning",
      raw: text.slice(0, 800),
      mapIdIssue,
    },
  ];
  listeners.forEach((l) => l());
}

function patchConsole() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  for (const level of ["error", "warn"] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      try {
        record(level, args);
      } catch {}
      original(...args);
    };
  }
}
patchConsole();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const EMPTY: MapsError[] = [];

export function useGoogleMapsErrors(): MapsError[] {
  return useSyncExternalStore(subscribe, () => captured, () => EMPTY);
}

/** شرح عربي لأشهر رموز أخطاء Google Maps */
export function explainMapsError(code: string, origin: string): { title: string; fix?: string } {
  const table: Record<string, { title: string; fix?: string }> = {
    RefererNotAllowedMapError: {
      title: "نطاق الموقع غير مسموح في قيود المفتاح (HTTP referrers).",
      fix: `في Google Cloud ← Credentials ← المفتاح ← Website restrictions أضف: ${origin}/* (وأي نطاق آخر للموقع).`,
    },
    InvalidKeyMapError: {
      title: "المفتاح غير صحيح أو غير موجود.",
      fix: "انسخ المفتاح من جديد والصقه في Vercel بدون مسافات أو علامات تنصيص، ثم أعد النشر.",
    },
    InvalidKey: { title: "صيغة المفتاح غير صحيحة.", fix: "تأكد أن المفتاح يبدأ بـ AIza ونسخته كاملًا." },
    MissingKeyMapError: { title: "تم تحميل الخريطة بدون مفتاح.", fix: "أضف NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ثم أعد النشر." },
    NoApiKeys: { title: "لم يُرسل أي مفتاح مع طلب الخريطة.", fix: "أضف NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ثم أعد النشر." },
    ApiNotActivatedMapError: {
      title: "خدمة Maps JavaScript API غير مفعّلة لمشروع هذا المفتاح.",
      fix: "فعّل Maps JavaScript API من APIs & Services ← Library.",
    },
    ApiTargetBlockedMapError: {
      title: "قيود المفتاح (API restrictions) لا تسمح بـ Maps JavaScript API.",
      fix: "في إعدادات المفتاح ← API restrictions أضف Maps JavaScript API.",
    },
    BillingNotEnabledMapError: {
      title: "مشروع المفتاح يتطلب حساب فوترة.",
      fix: "إذا كنت تستخدم Maps Demo Key فتأكد أنك لصقت مفتاح الـ Demo نفسه، لا مفتاحًا آخر من مشروع بلا فوترة.",
    },
    ExpiredKeyMapError: { title: "المفتاح منتهي الصلاحية.", fix: "أنشئ مفتاحًا جديدًا وحدّثه في Vercel." },
    DeletedApiProjectMapError: { title: "مشروع Google Cloud المرتبط بالمفتاح محذوف." },
    ProjectDeniedMapError: { title: "تم رفض الوصول لمشروع المفتاح." },
    OverQuotaMapError: {
      title: "تم تجاوز الحد المسموح (مع Demo Key: الحد اليومي).",
      fix: "انتظر لليوم التالي؛ مفتاح الـ Demo يتوقف مؤقتًا بدون أي رسوم.",
    },
    MapIdNotSupported: {
      title: "المفتاح لا يدعم Map ID أو العلامات المتقدمة.",
      fix: "تم التحويل لوضع التوافق تلقائيًا. لتثبيته: ضع NEXT_PUBLIC_GOOGLE_MAP_ID=none.",
    },
  };
  return table[code] ?? { title: "خطأ من Google Maps — راجع النص الأصلي بالأسفل." };
}
