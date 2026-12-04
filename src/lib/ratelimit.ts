import "server-only";
// تحديد معدل الطلبات داخل الذاكرة (لكل نسخة خادم).
// على Vercel قد تعمل عدة نسخ، لذا هذه حماية تقريبية ضد الاستهلاك المفرط وليست ضمانًا مطلقًا.
import { NextResponse } from "next/server";

const buckets = new Map<string, number[]>();
const daily = new Map<string, { day: string; n: number }>();

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "anon";
}

/** نافذة منزلقة: limit طلب خلال windowMs لكل (مسار، عنوان) */
export function rateLimit(req: Request, route: string, limit: number, windowMs = 60_000) {
  const key = `${route}:${clientIp(req)}`;
  const t = Date.now();
  const arr = (buckets.get(key) ?? []).filter((x) => t - x < windowMs);
  if (arr.length >= limit) {
    const retry = Math.ceil((windowMs - (t - arr[0])) / 1000);
    return NextResponse.json(
      { ok: false, status: { state: "rate_limited", code: "LOCAL_RATE_LIMIT", retryAfterSec: retry, at: new Date().toISOString() } },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }
  arr.push(t);
  buckets.set(key, arr);
  if (buckets.size > 5000) buckets.clear();
  return null;
}

/** سقف يومي عام لكل مسار (لكل نسخة) لحماية الحصص المجانية */
export function dailyCap(route: string, cap: number) {
  const day = new Date().toISOString().slice(0, 10);
  const cur = daily.get(route);
  const n = cur && cur.day === day ? cur.n : 0;
  if (n >= cap) {
    return NextResponse.json(
      { ok: false, status: { state: "quota_exhausted", code: "LOCAL_DAILY_CAP", at: new Date().toISOString() } },
      { status: 429 }
    );
  }
  daily.set(route, { day, n: n + 1 });
  return null;
}

export const envInt = (name: string, fallback: number) => {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

/** رفض الطلبات القادمة من مواقع أخرى (حماية من استخدام الواجهات خارج التطبيق) */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return null; // طلبات من نفس الصفحة في بعض المتصفحات أو أدوات الخادم
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host === host) return null;
  } catch {}
  return NextResponse.json({ ok: false, status: { state: "unauthorized", code: "CROSS_ORIGIN", at: new Date().toISOString() } }, { status: 403 });
}

/** فحص مشترك لكل مسارات API */
export function guard(req: Request, route: string, perMinute: number, dailyLimit: number) {
  return sameOrigin(req) ?? rateLimit(req, route, perMinute) ?? dailyCap(route, dailyLimit);
}
