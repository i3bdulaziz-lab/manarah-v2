import "server-only";
// عميل Gemini عبر REST مع: مهلات، إعادة محاولة بتراجع أسي وعشوائية، احترام Retry-After،
// قاطع دائرة لكل نموذج، تبديل تلقائي للنماذج، ومنع الطلبات المكررة.
// لا يُستخدم أي نموذج مدفوع تلقائيًا: النماذج الاحتياطية من القائمة المعرّفة أو المكتشفة من واجهة Models فقط،
// ومفتاح المستوى المجاني (بدون فوترة) لا يمكن أن يولّد رسومًا.
import { cleanEnv } from "../env";
import { classifyFetchError, classifyGoogleError, status } from "../status";
import type { ServiceStatus } from "../types";

const API = "https://generativelanguage.googleapis.com/v1beta";
export const geminiKey = () => cleanEnv(process.env["GEMINI_API_KEY"]);
export const primaryModel = () => cleanEnv(process.env["GEMINI_MODEL"]) || "gemini-3.8-flash";
const configuredFallbacks = () =>
  cleanEnv(process.env["GEMINI_FALLBACK_MODELS"])
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const autoDiscover = () => cleanEnv(process.env["GEMINI_AUTO_FALLBACK"]) !== "false";

export const LIMITS = {
  attemptTimeoutMs: 25_000,
  totalBudgetMs: 50_000,
  maxRetriesPerModel: 2,
  maxModels: 3,
  maxRetryAfterSec: 8,
};

/* ------------------------------ قاطع الدائرة ------------------------------ */
interface Breaker {
  failures: number;
  openUntil: number;
  reason?: ServiceStatus;
}
const breakers = new Map<string, Breaker>();
const breakerOf = (m: string) => breakers.get(m) ?? { failures: 0, openUntil: 0 };
const isOpen = (m: string) => breakerOf(m).openUntil > Date.now();
function trip(m: string, ms: number, reason: ServiceStatus) {
  breakers.set(m, { failures: breakerOf(m).failures, openUntil: Date.now() + ms, reason });
}
function fail(m: string, reason: ServiceStatus) {
  const b = breakerOf(m);
  const failures = b.failures + 1;
  breakers.set(m, { failures, openUntil: failures >= 3 ? Date.now() + 60_000 : b.openUntil, reason });
}
const succeed = (m: string) => breakers.set(m, { failures: 0, openUntil: 0 });
let credentialFailure: { until: number; status: ServiceStatus } | null = null;

/* --------------------------- اكتشاف النماذج المتاحة --------------------------- */
let discovered: { at: number; models: string[]; status: ServiceStatus } | null = null;

export async function listModels(force = false): Promise<{ models: string[]; status: ServiceStatus }> {
  if (!geminiKey()) return { models: [], status: status("not_configured", { code: "GEMINI_API_KEY" }) };
  if (!force && discovered && Date.now() - discovered.at < 3_600_000) return discovered;
  try {
    const res = await fetch(`${API}/models?pageSize=200`, {
      headers: { "x-goog-api-key": geminiKey() },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    if (!res.ok) {
      const st = classifyGoogleError(res.status, text, res.headers.get("retry-after"));
      return { models: [], status: st };
    }
    const json = JSON.parse(text) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
    const models = (json.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""));
    discovered = { at: Date.now(), models, status: status("ok") };
    return discovered;
  } catch (e) {
    return { models: [], status: classifyFetchError(e) };
  }
}

/** النماذج المناسبة للمستوى المجاني: Flash وFlash-Lite المستقرة فقط (بلا preview/exp/Pro) */
export const isFreeTierCandidate = (m: string) => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(m);

/**
 * ترتيب النماذج: الأساسي ← المعرّفة يدويًا ← المكتشفة (Flash/Flash-Lite المستقرة فقط).
 * إن نجح الاكتشاف تُستبعد النماذج غير الموجودة في قائمة المفتاح — فلا نهدر طلبًا على نموذج غير متاح (HTTP 404).
 */
export async function modelChain(): Promise<string[]> {
  const chain = [primaryModel(), ...configuredFallbacks()];
  if (autoDiscover()) {
    const { models } = await listModels();
    const stable = models.filter(isFreeTierCandidate).sort((a, b) => {
      const va = parseFloat(a.split("-")[1]);
      const vb = parseFloat(b.split("-")[1]);
      return vb - va || (a.includes("lite") ? 1 : -1);
    });
    if (models.length) {
      const listed = new Set(models);
      return [...new Set([...chain.filter((m) => listed.has(m)), ...stable])].slice(0, LIMITS.maxModels);
    }
    chain.push(...stable);
  }
  return [...new Set(chain)].slice(0, LIMITS.maxModels);
}

/* ------------------------------- التنفيذ المرن ------------------------------- */
export interface GenRequest {
  system: string;
  contents: { role: "user" | "model"; parts: { text: string }[] }[];
  generationConfig?: Record<string, unknown>;
}

export class AiError extends Error {
  constructor(public status: ServiceStatus, public attempts: { model: string; status: ServiceStatus }[]) {
    super(status.state);
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(new DOMException("Aborted", "AbortError"))), { once: true });
  });
const backoff = (attempt: number) => Math.min(6000, 700 * 2 ** attempt) * (0.6 + Math.random() * 0.8);

/**
 * يجرّب النماذج بالترتيب. `call` يُنفّذ طلبًا واحدًا لنموذج ويعيد Response.
 * يعيد أول استجابة ناجحة (ok) مع اسم النموذج.
 */
async function resilient(call: (model: string, signal: AbortSignal) => Promise<Response>, outer?: AbortSignal, budgetMs = LIMITS.totalBudgetMs) {
  if (!geminiKey()) throw new AiError(status("not_configured", { code: "GEMINI_API_KEY" }), []);
  if (credentialFailure && credentialFailure.until > Date.now()) throw new AiError(credentialFailure.status, []);
  const started = Date.now();
  const attempts: { model: string; status: ServiceStatus }[] = [];
  const chain = await modelChain();

  for (const model of chain) {
    if (isOpen(model)) {
      attempts.push({ model, status: breakerOf(model).reason ?? status("outage", { code: "CIRCUIT_OPEN" }) });
      continue;
    }
    for (let attempt = 0; attempt <= LIMITS.maxRetriesPerModel; attempt++) {
      const remaining = budgetMs - (Date.now() - started);
      if (remaining < 3000) throw new AiError(status("timeout", { code: "TOTAL_BUDGET" }), attempts);
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort();
      outer?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), Math.min(LIMITS.attemptTimeoutMs, remaining));
      let st: ServiceStatus;
      try {
        const res = await call(model, ctrl.signal);
        clearTimeout(timer);
        if (res.ok) {
          succeed(model);
          return { res, model, attempts };
        }
        st = classifyGoogleError(res.status, await res.text(), res.headers.get("retry-after"));
      } catch (e) {
        clearTimeout(timer);
        if (outer?.aborted) throw new AiError(status("unknown", { code: "CANCELLED" }), attempts);
        st = classifyFetchError(e);
      } finally {
        outer?.removeEventListener("abort", onAbort);
      }
      attempts.push({ model, status: st });

      // لا إعادة محاولة لمفاتيح غير صالحة أو صلاحيات — تتوقف كل النماذج
      if (st.state === "invalid_credentials" || st.state === "unauthorized" || st.state === "billing" || st.state === "not_configured") {
        credentialFailure = { until: Date.now() + 5 * 60_000, status: st };
        throw new AiError(st, attempts);
      }
      // نموذج غير موجود/غير مدعوم ⇒ النموذج التالي وإيقافه ساعة
      if (st.state === "unsupported" || (st.code ?? "").startsWith("HTTP 400")) {
        trip(model, 3_600_000, st);
        break;
      }
      // الحصة اليومية لهذا النموذج ⇒ لا إعادة محاولة اليوم (ساعة كحد أدنى)
      if (st.state === "quota_exhausted") {
        trip(model, 3_600_000, st);
        break;
      }
      // تجاوز معدل لحظي ⇒ ننتظر إذا كانت المهلة قصيرة، وإلا ننتقل
      if (st.state === "rate_limited") {
        const wait = st.retryAfterSec ?? 0;
        if (attempt < LIMITS.maxRetriesPerModel && wait > 0 && wait <= LIMITS.maxRetryAfterSec) {
          await sleep(wait * 1000, outer);
          continue;
        }
        trip(model, Math.max(30_000, wait * 1000), st);
        break;
      }
      // 5xx / شبكة / مهلة ⇒ تراجع أسي مع عشوائية
      fail(model, st);
      if (attempt < LIMITS.maxRetriesPerModel) await sleep(backoff(attempt), outer);
    }
  }
  const last = attempts.at(-1)?.status ?? status("outage");
  throw new AiError(last, attempts);
}

const body = (r: GenRequest) =>
  JSON.stringify({ systemInstruction: { parts: [{ text: r.system }] }, contents: r.contents, generationConfig: { temperature: 0.3, ...r.generationConfig } });

/** توليد JSON منظم (للرؤى الاستراتيجية) */
export async function generateJson(r: GenRequest, signal?: AbortSignal, budgetMs?: number): Promise<{ data: unknown; model: string }> {
  const { res, model } = await resilient(
    (m, s) =>
      fetch(`${API}/models/${encodeURIComponent(m)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
        body: body({ ...r, generationConfig: { responseMimeType: "application/json", ...r.generationConfig } }),
        cache: "no-store",
        signal: s,
      }),
    signal,
    budgetMs
  );
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return { data: JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")), model };
  } catch {
    throw new AiError(status("unknown", { code: "INVALID_JSON", detail: `finish=${json.candidates?.[0]?.finishReason ?? "?"}` }), []);
  }
}

/** بث نصي (للمحلل الاستراتيجي): إعادة المحاولة والتبديل تتم قبل وصول أول جزء فقط */
export async function streamText(r: GenRequest, signal?: AbortSignal, budgetMs?: number) {
  const { res, model } = await resilient(
    (m, s) =>
      fetch(`${API}/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
        body: body(r),
        cache: "no-store",
        signal: s,
      }),
    signal,
    budgetMs
  );
  const info = { finishReason: "", blockReason: "", chunks: 0 };
  async function* chunks() {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const handle = (raw: string) => {
      const line = raw.trim();
      if (!line.startsWith("data:")) return "";
      try {
        const j = JSON.parse(line.slice(5)) as {
          candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
          promptFeedback?: { blockReason?: string };
        };
        const c = j.candidates?.[0];
        if (c?.finishReason) info.finishReason = c.finishReason;
        if (j.promptFeedback?.blockReason) info.blockReason = j.promptFeedback.blockReason;
        return c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
      } catch {
        return "";
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const t = handle(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (t) {
          info.chunks++;
          yield t;
        }
      }
    }
    const t = handle(buf);
    if (t) {
      info.chunks++;
      yield t;
    }
    if (!info.chunks) {
      const why = info.blockReason || info.finishReason;
      throw new AiError(
        status(why === "SAFETY" || info.blockReason ? "unknown" : "outage", {
          code: `EMPTY_RESPONSE${why ? ` (${why})` : ""}`,
          detail: why === "SAFETY" || info.blockReason ? "رفض النموذج إنتاج رد لهذا السؤال بسبب سياسة المحتوى." : "أنهى النموذج البث دون أي نص.",
        }),
        []
      );
    }
  }
  return { model, chunks: chunks(), info };
}

/** منع الطلبات المكررة المتزامنة: نفس المفتاح ⇒ نفس الوعد */
const inflight = new Map<string, Promise<unknown>>();
export function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const cur = inflight.get(key) as Promise<T> | undefined;
  if (cur) return cur;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function aiHealth() {
  return {
    configured: !!geminiKey(),
    primary: primaryModel(),
    configuredFallbacks: configuredFallbacks(),
    autoDiscover: autoDiscover(),
    circuits: [...breakers.entries()]
      .filter(([, b]) => b.openUntil > Date.now())
      .map(([m, b]) => ({ model: m, openForSec: Math.round((b.openUntil - Date.now()) / 1000), state: b.reason?.state })),
  };
}

/** وصف مختصر لمحاولات النماذج (بلا مفاتيح) لعرضه للمستخدم */
export const attemptsSummary = (attempts: { model: string; status: ServiceStatus }[]) =>
  attempts.map((a) => `${a.model}: ${a.status.code ?? a.status.state}`).join(" · ").slice(0, 400);

/**
 * اختبار اتصال مستقل: (1) قائمة النماذج المتاحة للمفتاح، (2) طلب بث قصير جدًا عبر المسار نفسه الذي يستخدمه المحلل.
 * يستهلك طلبًا واحدًا من الحصة المجانية (ونموذجًا احتياطيًا عند الفشل فقط).
 */
export async function testGemini(signal?: AbortSignal) {
  const t0 = Date.now();
  const list = await listModels(true);
  const free = list.models.filter(isFreeTierCandidate);
  const base = {
    provider: "gemini" as const,
    configured: !!geminiKey(),
    primary: primaryModel(),
    primaryListed: list.models.length ? list.models.includes(primaryModel()) : null,
    modelsStatus: list.status,
    freeTierModels: free.slice(0, 12),
    totalModels: list.models.length,
    chain: await modelChain(),
  };
  if (!base.configured) return { ...base, ok: false, status: status("not_configured", { code: "GEMINI_API_KEY" }) };
  try {
    const { model, chunks, info } = await streamText(
      { system: "أنت أداة اختبار. أجب بكلمة واحدة فقط.", contents: [{ role: "user", parts: [{ text: "اكتب: متصل" }] }], generationConfig: { maxOutputTokens: 256, temperature: 0 } },
      signal
    );
    const firstByteMs = Date.now() - t0;
    let text = "";
    for await (const c of chunks) text += c;
    return { ...base, ok: true, status: status("ok", { code: model }), model, reply: text.trim().slice(0, 40), streamChunks: info.chunks, finishReason: info.finishReason || null, firstByteMs, totalMs: Date.now() - t0 };
  } catch (e) {
    const err = e instanceof AiError ? e : null;
    const st = err?.status ?? status("unknown", { code: (e as Error)?.name });
    return { ...base, ok: false, status: { ...st, detail: [st.detail, err && attemptsSummary(err.attempts)].filter(Boolean).join(" — ") || undefined }, totalMs: Date.now() - t0 };
  }
}

/** للاختبارات فقط */
export function __resetAi() {
  breakers.clear();
  discovered = null;
  credentialFailure = null;
}
