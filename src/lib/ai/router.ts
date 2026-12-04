import "server-only";
// موجّه مزودي الذكاء الاصطناعي: Gemini أساسي ← OpenRouter (نماذج مجانية فقط) احتياطي تلقائي.
// - الانتقال يتم قبل وصول أول جزء من الرد فقط؛ السياق والمحادثة نفسها تُرسل للمزود التالي (لا فقد للسياق).
// - عند انتهاء حصة مزود يُوقف حتى موعد تجدّدها فلا تتكرر الطلبات المرفوضة.
// - ميزانية زمنية مشتركة تحت حد Vercel (60ث).
import { status } from "../status";
import type { ServiceStatus } from "../types";
import { AiError, attemptsSummary, generateJson, geminiKey, streamText, type GenRequest } from "./gemini";
import { openrouterKey, orBlocked, orGenerateJson, orStreamText } from "./openrouter";

export type AiProvider = "gemini" | "openrouter";
export const PROVIDER_LABEL: Record<AiProvider, string> = { gemini: "Gemini", openrouter: "OpenRouter" };

const TOTAL_MS = 55_000;

/* ------------------------- إيقاف Gemini عند انتهاء الحصة ------------------------- */
export function nextPacificMidnight(from = Date.now()): number {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(fmt.formatToParts(new Date(from)).map((x) => [x.type, x.value]));
  const secs = (Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second);
  return from + (86400 - secs) * 1000;
}

let geminiBlock: { until: number; status: ServiceStatus } | null = null;
export const geminiBlocked = () => (geminiBlock && geminiBlock.until > Date.now() ? geminiBlock : null);

function noteGemini(e: AiError) {
  const st = e.status;
  // كل النماذج المجربة انتهت حصتها ⇒ إيقاف حتى منتصف الليل بتوقيت المحيط الهادئ (موعد تجدد حصص Gemini)
  const allQuota = e.attempts.length > 0 && e.attempts.every((a) => a.status.state === "quota_exhausted");
  if (allQuota || st.state === "quota_exhausted") geminiBlock = { until: nextPacificMidnight(), status: st };
  else if (st.state === "invalid_credentials" || st.state === "unauthorized" || st.state === "billing") geminiBlock = { until: Date.now() + 3_600_000, status: st };
}

const skipped = (b: { until: number; status: ServiceStatus }) =>
  status(b.status.state, { code: `${b.status.code ?? b.status.state} — لم يُرسل أي طلب`, detail: "المزود موقوف مؤقتًا حتى تتجدد حصته.", retryAfterSec: Math.ceil((b.until - Date.now()) / 1000) });

export interface ProviderFailure {
  provider: AiProvider;
  status: ServiceStatus;
}

/** خطأ نهائي بعد فشل كل المزودين — يحمل تفاصيل كل مزود، وموعد أقرب استئناف إن كان الكل موقوفًا */
export class AllProvidersFailed extends Error {
  constructor(public failures: ProviderFailure[], public status: ServiceStatus) {
    super(status.state);
  }
}

function combine(failures: ProviderFailure[]): ServiceStatus {
  const order = ["invalid_credentials", "billing", "quota_exhausted", "rate_limited", "unsupported", "timeout", "outage", "network", "not_configured", "unknown"];
  const main = [...failures].sort((a, b) => order.indexOf(a.status.state) - order.indexOf(b.status.state))[0]?.status ?? status("unknown");
  const waits = failures.map((f) => f.status.retryAfterSec).filter((x): x is number => typeof x === "number" && x > 0);
  const allWaiting = failures.length > 0 && waits.length === failures.length;
  return status(main.state, {
    code: failures.length > 1 ? `تعذّر الرد من كل المزودين (${failures.map((f) => PROVIDER_LABEL[f.provider]).join("، ")})` : main.code,
    detail: failures.map((f) => `${PROVIDER_LABEL[f.provider]} — ${[f.status.code, f.status.detail].filter(Boolean).join(": ")}`).join(" ‖ ").slice(0, 900),
    retryAfterSec: allWaiting ? Math.min(...waits) : undefined,
  });
}

function asFailure(provider: AiProvider, e: unknown): ProviderFailure {
  if (e instanceof AiError) {
    const extra = e.attempts.length ? `المحاولات: ${attemptsSummary(e.attempts)}` : "";
    return { provider, status: { ...e.status, detail: [e.status.detail, extra].filter(Boolean).join(" — ") || undefined } };
  }
  return { provider, status: status("unknown", { code: (e as Error)?.name || "ERROR", detail: (e as Error)?.message?.slice(0, 160) }) };
}

const configured = (p: AiProvider) => (p === "gemini" ? !!geminiKey() : !!openrouterKey());

/* ------------------------------- البث النصي ------------------------------- */
export interface ChatStream {
  provider: AiProvider;
  model: string;
  failures: ProviderFailure[];
  chunks: AsyncGenerator<string>;
  info: () => { servedModel?: string; chunks: number };
}

export async function streamChat(r: GenRequest, signal?: AbortSignal, only?: AiProvider): Promise<ChatStream> {
  const started = Date.now();
  const failures: ProviderFailure[] = [];
  const providers: AiProvider[] = only ? [only] : ["gemini", "openrouter"];
  const orAvailable = configured("openrouter") && !orBlocked() && !only;

  for (const provider of providers) {
    if (signal?.aborted) throw new AiError(status("unknown", { code: "CANCELLED" }), []);
    if (!configured(provider)) {
      if (only || provider === "gemini") failures.push({ provider, status: status("not_configured", { code: provider === "gemini" ? "GEMINI_API_KEY" : "OPENROUTER_API_KEY" }) });
      continue;
    }
    const blocked = provider === "gemini" ? geminiBlocked() : orBlocked();
    if (blocked && provider === "gemini") {
      failures.push({ provider, status: skipped(blocked) });
      continue;
    }
    const remaining = TOTAL_MS - (Date.now() - started);
    // Gemini يترك وقتًا كافيًا للاحتياطي إن وُجد
    const budget = provider === "gemini" && orAvailable ? Math.min(24_000, remaining) : remaining;
    if (budget < 4000) break;
    try {
      const s = provider === "gemini" ? await streamText(r, signal, budget) : await orStreamText(r, { budgetMs: budget, signal });
      // نسحب أول جزء هنا: إن فشل المزود قبل أي نص ننتقل للتالي دون أن يرى المستخدم ردًا مبتورًا
      const first = await s.chunks.next();
      const info = s.info as { chunks: number; servedModel?: string };
      async function* all() {
        if (!first.done) yield first.value;
        yield* s.chunks;
      }
      return { provider, model: s.model, failures, chunks: all(), info: () => info };
    } catch (e) {
      if (signal?.aborted) throw new AiError(status("unknown", { code: "CANCELLED" }), []);
      if (provider === "gemini" && e instanceof AiError) noteGemini(e);
      failures.push(asFailure(provider, e));
    }
  }
  if (!failures.length) failures.push({ provider: "gemini", status: status("not_configured", { code: "NO_AI_PROVIDER" }) });
  throw new AllProvidersFailed(failures, combine(failures));
}

/* ------------------------------- JSON (الرؤى) ------------------------------- */
export async function generateJsonAny(r: GenRequest, signal?: AbortSignal, schemaHint?: string): Promise<{ data: unknown; model: string; provider: AiProvider; failures: ProviderFailure[] }> {
  const started = Date.now();
  const failures: ProviderFailure[] = [];
  const orAvailable = configured("openrouter") && !orBlocked();
  if (configured("gemini")) {
    const b = geminiBlocked();
    if (b) failures.push({ provider: "gemini", status: skipped(b) });
    else
      try {
        const g = await generateJson(r, signal, orAvailable ? 26_000 : TOTAL_MS);
        return { ...g, provider: "gemini", failures };
      } catch (e) {
        if (signal?.aborted) throw e;
        if (e instanceof AiError) noteGemini(e);
        failures.push(asFailure("gemini", e));
      }
  } else failures.push({ provider: "gemini", status: status("not_configured", { code: "GEMINI_API_KEY" }) });

  if (configured("openrouter")) {
    try {
      const o = await orGenerateJson(r, { budgetMs: TOTAL_MS - (Date.now() - started), signal, schemaHint });
      return { ...o, provider: "openrouter", failures };
    } catch (e) {
      failures.push(asFailure("openrouter", e));
    }
  }
  throw new AllProvidersFailed(failures, combine(failures));
}

export function routerHealth() {
  const g = geminiBlocked();
  return { geminiBlocked: g ? { state: g.status.state, forSec: Math.round((g.until - Date.now()) / 1000) } : null };
}

/** للاختبارات فقط */
export function __resetRouter() {
  geminiBlock = null;
}
