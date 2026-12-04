"use client";
// حالة مزودي الذكاء الاصطناعي في لوحة التشخيص + إيقاف الإرسال من المتصفح عند انتهاء حصة كل المزودين.
// يُخزَّن في sessionStorage موعد الاستئناف وسببه فقط.
import { setService } from "./connection";
import { status } from "./status";
import type { ServiceStatus } from "./types";

export type AiProvider = "gemini" | "openrouter";
export interface ProviderFailure {
  provider: AiProvider;
  status: ServiceStatus;
}

/** نجاح مزود: اسم النموذج المستخدم يظهر في لوحة التشخيص؛ وإن سبقه فشل مزود آخر يظهر سببه أيضًا */
export function reportAiSuccess(provider: AiProvider, model: string, failures: ProviderFailure[] = []) {
  for (const f of failures) if (f.provider !== provider) setService(f.provider, f.status);
  setService(provider, status("ok", { code: model, detail: failures.length ? `يعمل احتياطيًا بعد تعذّر ${failures.map((f) => (f.provider === "gemini" ? "Gemini" : "OpenRouter")).join("، ")}` : undefined }));
}

export function reportAiFailures(failures: ProviderFailure[] | undefined, fallback: ServiceStatus) {
  if (failures?.length) for (const f of failures) setService(f.provider, f.status);
  else setService("gemini", fallback);
}

const KEY = "manarah:ai-block";
const STOP = new Set(["quota_exhausted", "rate_limited", "invalid_credentials", "billing", "not_configured"]);

/** إن فشل كل المزودين بسبب الحصة/المعدل (أو موقوفين) ⇒ لا نرسل طلبات جديدة حتى موعد الاستئناف */
export function noteAiFailure(st: ServiceStatus, failures?: ProviderFailure[]) {
  const all = failures?.length ? failures : [{ provider: "gemini" as const, status: st }];
  if (!all.every((f) => STOP.has(f.status.state))) return;
  const sec = st.retryAfterSec ?? (all.some((f) => f.status.state === "quota_exhausted") ? 3600 : all.some((f) => f.status.state === "rate_limited") ? 60 : 0);
  if (!sec) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ until: Date.now() + Math.min(sec, 86_400) * 1000, status: st }));
  } catch {}
}

export function aiBlock(): { until: number; status: ServiceStatus } | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as { until: number; status: ServiceStatus };
    if (b.until > Date.now()) return b;
    sessionStorage.removeItem(KEY);
  } catch {}
  return null;
}

export function clearAiBlock() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}
