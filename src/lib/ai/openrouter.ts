import "server-only";
// OpenRouter — مزود احتياطي للمحلل الاستراتيجي، بنماذج مجانية فقط (منع صارم للمدفوع).
// ضمانات منع التكلفة (ثلاث طبقات مستقلة):
//   1) لا يُقبل إلا معرّف ينتهي بـ ":free" ويظهر في /api/v1/models بأسعار صفرية في كل البنود.
//   2) كل طلب يحمل provider.max_price = 0 ⇒ يرفض OpenRouter أي مزود بسعر أعلى من صفر.
//   3) لا توجيه تلقائي (لا openrouter/auto ولا مصفوفة models) ⇒ لا ينتقل OpenRouter لنموذج آخر من تلقاء نفسه.
// المفتاح OPENROUTER_API_KEY يُقرأ على الخادم فقط ولا يُعاد في أي استجابة.
import { cleanEnv } from "../env";
import { classifyFetchError, sanitize, status } from "../status";
import type { ServiceStatus } from "../types";
import { AiError, type GenRequest } from "./gemini";

const API = "https://openrouter.ai/api/v1";
export const openrouterKey = () => cleanEnv(process.env["OPENROUTER_API_KEY"]);
const preferred = () =>
  cleanEnv(process.env["OPENROUTER_MODELS"])
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const OR_LIMITS = { attemptTimeoutMs: 22_000, maxModels: 3, minContext: 16_000 };

/* ------------------------------ النماذج المجانية ------------------------------ */
export interface OrModel {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: Record<string, string | number | null | undefined>;
  architecture?: { output_modalities?: string[]; modality?: string };
}

/** مجاني حصرًا: لاحقة :free + كل بنود التسعير صفر (أي بند غير صفري أو غير مقروء ⇒ مرفوض) */
export function isStrictlyFree(m: OrModel): boolean {
  if (!/^[a-z0-9._-]+\/[a-z0-9._:-]+:free$/i.test(m.id)) return false;
  if (m.id.startsWith("openrouter/")) return false; // موجِّهات تلقائية
  const p = m.pricing;
  if (!p || !Object.keys(p).length) return false;
  for (const v of Object.values(p)) {
    if (v == null || v === "") continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n !== 0) return false;
  }
  if (p.prompt == null || p.completion == null) return false;
  const out = m.architecture?.output_modalities;
  if (out && !out.includes("text")) return false;
  return (m.context_length ?? 0) >= OR_LIMITS.minContext;
}

/** العائلات الصينية أولًا (DeepSeek, Qwen, GLM, Kimi, MiniMax)، ثم غيرها؛ نماذج الاستدلال الطويل (r1/thinking) لاحقًا لبطئها */
const FAMILY = [/^deepseek\//, /^qwen\//, /^(z-ai|thudm|zhipu)\//, /^moonshotai\//, /^minimax\//, /^tencent\//, /^baidu\//];
export const isChinese = (id: string) => FAMILY.some((r) => r.test(id));
export function rankFree(models: OrModel[]): string[] {
  const score = (m: OrModel) => {
    const fam = FAMILY.findIndex((r) => r.test(m.id));
    const slow = /(r1|thinking|reason)/i.test(m.id) ? 1 : 0;
    const size = Number(m.id.match(/(\d+)b/i)?.[1] ?? 0);
    return [fam < 0 ? 1 : 0, slow, fam < 0 ? 99 : fam, -size, -(m.context_length ?? 0)];
  };
  return [...models]
    .sort((a, b) => {
      const sa = score(a);
      const sb = score(b);
      for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] - sb[i];
      return a.id.localeCompare(b.id);
    })
    .map((m) => m.id);
}

let catalog: { at: number; free: string[]; status: ServiceStatus } | null = null;

export async function listFreeModels(force = false): Promise<{ free: string[]; status: ServiceStatus }> {
  if (!force && catalog && Date.now() - catalog.at < 3_600_000) return catalog;
  try {
    const res = await fetch(`${API}/models`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const text = await res.text();
    if (!res.ok) return { free: [], status: classifyOpenRouter(res.status, text, res.headers) };
    const data = (JSON.parse(text) as { data?: OrModel[] }).data ?? [];
    catalog = { at: Date.now(), free: rankFree(data.filter(isStrictlyFree)), status: status("ok") };
    return catalog;
  } catch (e) {
    return { free: [], status: classifyFetchError(e) };
  }
}

/** سلسلة النماذج: المفضلة من OPENROUTER_MODELS (إن كانت مجانية فعلًا) ثم الأفضل ترتيبًا */
export async function orChain(): Promise<{ chain: string[]; status: ServiceStatus }> {
  const { free, status: st } = await listFreeModels();
  const allowed = new Set(free);
  const chain = [...new Set([...preferred().filter((m) => allowed.has(m)), ...free])].filter((m) => !isOpen(m));
  return { chain: chain.slice(0, OR_LIMITS.maxModels), status: st };
}

/* ------------------------------- تصنيف الأخطاء ------------------------------- */
const nextUtcMidnight = (now = Date.now()) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

export function classifyOpenRouter(http: number, body: string, headers?: Headers | null): ServiceStatus {
  let msg = "";
  let raw: string | undefined;
  try {
    const j = JSON.parse(body) as { error?: { message?: string; code?: number; metadata?: { raw?: string; provider_name?: string } } };
    msg = j.error?.message ?? "";
    raw = j.error?.metadata?.raw;
  } catch {
    msg = body;
  }
  const detail = sanitize([msg, raw].filter(Boolean).join(" — "), 220) || undefined;
  const reset = Number(headers?.get("x-ratelimit-reset") ?? NaN); // طابع زمني بالمللي ثانية
  const retryHeader = Number(headers?.get("retry-after") ?? NaN);
  const untilReset = Number.isFinite(reset) && reset > Date.now() ? Math.ceil((reset - Date.now()) / 1000) : undefined;
  if (http === 401) return status("invalid_credentials", { code: "HTTP 401 — مفتاح OpenRouter غير صالح", detail });
  if (http === 402) return status("billing", { code: "HTTP 402 — رصيد OpenRouter سالب أو الطلب يتطلب دفعًا (لم يُنفّذ)", detail });
  if (http === 403) return status("unauthorized", { code: "HTTP 403 — رفض الإشراف/الصلاحيات", detail });
  if (http === 404) return status("unsupported", { code: "HTTP 404 — النموذج غير متاح حاليًا", detail });
  if (http === 408) return status("timeout", { code: "HTTP 408 — انتهت المهلة", detail });
  if (http === 429) {
    if (/per-day|per day|daily/i.test(msg))
      return status("quota_exhausted", { code: "HTTP 429 — انتهت الحصة اليومية للنماذج المجانية", detail, retryAfterSec: untilReset ?? Math.ceil((nextUtcMidnight() - Date.now()) / 1000) });
    if (/per-min|per minute/i.test(msg)) return status("rate_limited", { code: "HTTP 429 — تجاوز حد الطلبات في الدقيقة", detail, retryAfterSec: untilReset ?? 60 });
    return status("rate_limited", { code: "HTTP 429 — النموذج مزدحم لدى المزود", detail, retryAfterSec: Number.isFinite(retryHeader) ? retryHeader : untilReset });
  }
  if (http === 400) return status("unknown", { code: "HTTP 400 — طلب غير مقبول", detail });
  if (http >= 500) return status("outage", { code: `HTTP ${http} — خطأ لدى المزود`, detail });
  return status("unknown", { code: `HTTP ${http}`, detail });
}

/* ------------------------- قواطع: لكل نموذج وللمزود كله ------------------------- */
const modelTrips = new Map<string, number>();
const isOpen = (m: string) => (modelTrips.get(m) ?? 0) > Date.now();
let providerBlock: { until: number; status: ServiceStatus } | null = null;

export const orBlocked = () => (providerBlock && providerBlock.until > Date.now() ? providerBlock : null);

function noteProvider(st: ServiceStatus) {
  const ms =
    st.state === "quota_exhausted"
      ? (st.retryAfterSec ?? 3600) * 1000
      : st.state === "invalid_credentials" || st.state === "billing" || st.state === "unauthorized"
        ? 3_600_000
        : st.state === "rate_limited" && /الدقيقة/.test(st.code ?? "")
          ? Math.max(30, st.retryAfterSec ?? 60) * 1000
          : 0;
  if (ms) providerBlock = { until: Date.now() + ms, status: st };
  return !!ms;
}

/* ------------------------------- الطلبات ------------------------------- */
type OrMessage = { role: "system" | "user" | "assistant"; content: string };

/** تحويل الطلب المحايد (بصيغة Gemini) إلى رسائل OpenAI — نفس السياق ونفس المحادثة */
export function toMessages(r: GenRequest): OrMessage[] {
  return [{ role: "system", content: r.system }, ...r.contents.map((c) => ({ role: c.role === "model" ? ("assistant" as const) : ("user" as const), content: c.parts.map((p) => p.text).join("") }))];
}

const SITE = "https://spatial-intelligence-iota.vercel.app";
function payload(model: string, r: GenRequest, stream: boolean, json = false) {
  const gc = (r.generationConfig ?? {}) as { temperature?: number; maxOutputTokens?: number };
  return JSON.stringify({
    model,
    messages: toMessages(r),
    stream,
    temperature: gc.temperature ?? 0.3,
    ...(gc.maxOutputTokens ? { max_tokens: Math.max(gc.maxOutputTokens, 64) } : {}),
    ...(json ? { response_format: { type: "json_object" } } : {}),
    // الطبقة الثانية من منع التكلفة: سقف سعر صفري لكل مزوّد يخدم هذا النموذج
    provider: { max_price: { prompt: 0, completion: 0 } },
  });
}

function post(model: string, body: string, signal: AbortSignal) {
  return fetch(`${API}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${openrouterKey()}`, "Content-Type": "application/json", "HTTP-Referer": SITE, "X-Title": "MANARAH" },
    body,
    cache: "no-store",
    signal,
  });
}

/** يجرب النماذج المجانية بالترتيب (طلب واحد لكل نموذج — بلا إعادة محاولة تستهلك الحصة اليومية) */
async function tryModels(make: (model: string) => string, budgetMs: number, outer?: AbortSignal) {
  if (!openrouterKey()) throw new AiError(status("not_configured", { code: "OPENROUTER_API_KEY" }), []);
  const blocked = orBlocked();
  if (blocked) throw new AiError({ ...blocked.status, retryAfterSec: Math.ceil((blocked.until - Date.now()) / 1000) }, [{ model: "openrouter", status: status(blocked.status.state, { code: `${blocked.status.code} — لم يُرسل أي طلب` }) }]);
  const started = Date.now();
  const { chain, status: catSt } = await orChain();
  if (!chain.length) throw new AiError(catSt.state === "ok" ? status("unsupported", { code: "NO_FREE_MODELS", detail: "لا توجد نماذج مجانية متاحة حاليًا على OpenRouter." }) : catSt, []);
  const attempts: { model: string; status: ServiceStatus }[] = [];
  for (const model of chain) {
    const remaining = budgetMs - (Date.now() - started);
    if (remaining < 3000) break;
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    outer?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => ctrl.abort(), Math.min(OR_LIMITS.attemptTimeoutMs, remaining));
    let st: ServiceStatus;
    try {
      const res = await post(model, make(model), ctrl.signal);
      clearTimeout(timer);
      if (res.ok) return { res, model, attempts, ctrl, onAbort };
      st = classifyOpenRouter(res.status, await res.text(), res.headers);
    } catch (e) {
      clearTimeout(timer);
      if (outer?.aborted) throw new AiError(status("unknown", { code: "CANCELLED" }), attempts);
      st = classifyFetchError(e);
    }
    outer?.removeEventListener("abort", onAbort);
    attempts.push({ model, status: st });
    if (noteProvider(st)) throw new AiError(st, attempts); // حصة يومية/مفتاح/رصيد ⇒ توقف فوري لكل النماذج
    modelTrips.set(model, Date.now() + (st.state === "rate_limited" ? Math.max(60, st.retryAfterSec ?? 300) : 600) * 1000);
  }
  throw new AiError(attempts.at(-1)?.status ?? status("timeout", { code: "TOTAL_BUDGET" }), attempts);
}

/** بث نصي بصيغة SSE المتوافقة مع OpenAI */
export async function orStreamText(r: GenRequest, opts: { budgetMs: number; signal?: AbortSignal }) {
  const { res, model, ctrl, onAbort } = await tryModels((m) => payload(m, r, true), opts.budgetMs, opts.signal);
  const info = { finishReason: "", chunks: 0, servedModel: model };
  async function* chunks() {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const idle = () => setTimeout(() => ctrl.abort(), OR_LIMITS.attemptTimeoutMs);
    let t = idle();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(t);
        t = idle();
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line || line.startsWith(":") || !line.startsWith("data:")) continue; // ": OPENROUTER PROCESSING"
          const data = line.slice(5).trim();
          if (data === "[DONE]") continue;
          let j: { model?: string; error?: { message?: string; code?: number }; choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[] };
          try {
            j = JSON.parse(data);
          } catch {
            continue;
          }
          if (j.model) info.servedModel = j.model;
          if (j.error) throw new AiError(classifyOpenRouter(j.error.code ?? 500, JSON.stringify({ error: j.error })), [{ model, status: status("outage") }]);
          const c = j.choices?.[0];
          if (c?.finish_reason) info.finishReason = c.finish_reason;
          if (c?.finish_reason === "error") throw new AiError(status("outage", { code: "MID_STREAM_ERROR", detail: "توقف المزود أثناء البث." }), []);
          const text = c?.delta?.content;
          if (text) {
            info.chunks++;
            yield text;
          }
        }
      }
    } finally {
      clearTimeout(t);
      opts.signal?.removeEventListener("abort", onAbort);
    }
    if (!info.chunks) throw new AiError(status("outage", { code: `EMPTY_RESPONSE${info.finishReason ? ` (${info.finishReason})` : ""}`, detail: "أنهى النموذج البث دون أي نص." }), []);
  }
  return { model, chunks: chunks(), info };
}

/** توليد JSON (للرؤى) — المخطط يُشرح في التعليمات لأن النماذج المجانية لا تدعم كلها responseSchema */
export async function orGenerateJson(r: GenRequest, opts: { budgetMs: number; signal?: AbortSignal; schemaHint?: string }) {
  const req: GenRequest = {
    ...r,
    system: `${r.system}\n\nأعد JSON صالحًا فقط بلا أي نص قبله أو بعده.${opts.schemaHint ? `\nالمخطط:\n${opts.schemaHint}` : ""}`,
  };
  const { res, model, onAbort } = await tryModels((m) => payload(m, req, false, true), opts.budgetMs, opts.signal);
  opts.signal?.removeEventListener("abort", onAbort);
  const json = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
  const text = json.choices?.[0]?.message?.content ?? "";
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  try {
    return { data: JSON.parse(text.slice(start, end + 1)), model: json.model ?? model };
  } catch {
    throw new AiError(status("unknown", { code: "INVALID_JSON", detail: `النموذج ${model} لم يُعد JSON صالحًا.` }), []);
  }
}

/** معلومات المفتاح (حد الاستخدام، المستوى المجاني) — بلا المفتاح نفسه */
export async function orKeyInfo(): Promise<{ status: ServiceStatus; freeTier?: boolean; label?: string; limitRemaining?: number | null }> {
  if (!openrouterKey()) return { status: status("not_configured", { code: "OPENROUTER_API_KEY" }) };
  try {
    const res = await fetch(`${API}/key`, { headers: { Authorization: `Bearer ${openrouterKey()}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    const text = await res.text();
    if (!res.ok) return { status: classifyOpenRouter(res.status, text, res.headers) };
    const d = (JSON.parse(text) as { data?: { is_free_tier?: boolean; label?: string; limit_remaining?: number | null } }).data ?? {};
    return { status: status("ok"), freeTier: d.is_free_tier, label: d.label ? sanitize(d.label, 40).replace(/sk-or-[\w-]+/g, "•••") : undefined, limitRemaining: d.limit_remaining ?? null };
  } catch (e) {
    return { status: classifyFetchError(e) };
  }
}

export function orHealth() {
  const b = orBlocked();
  return {
    configured: !!openrouterKey(),
    preferred: preferred(),
    blocked: b ? { state: b.status.state, forSec: Math.round((b.until - Date.now()) / 1000) } : null,
    trippedModels: [...modelTrips.entries()].filter(([, t]) => t > Date.now()).map(([m, t]) => ({ model: m, forSec: Math.round((t - Date.now()) / 1000) })),
  };
}

/** اختبار اتصال مستقل بـ OpenRouter: المفتاح، النماذج المجانية، ثم طلب بث قصير بنموذج مجاني */
export async function testOpenRouter(signal?: AbortSignal) {
  const t0 = Date.now();
  const [cat, key] = await Promise.all([listFreeModels(true), orKeyInfo()]);
  const { chain } = await orChain();
  const base = {
    provider: "openrouter" as const,
    configured: !!openrouterKey(),
    modelsStatus: cat.status,
    keyStatus: key.status,
    freeTier: key.freeTier ?? null,
    freeTierModels: cat.free.slice(0, 12),
    chineseModels: cat.free.filter(isChinese).slice(0, 8),
    totalFree: cat.free.length,
    chain,
  };
  if (!base.configured) return { ...base, ok: false, status: status("not_configured", { code: "OPENROUTER_API_KEY" }) };
  if (key.status.state !== "ok" && key.status.state !== "network" && key.status.state !== "timeout") return { ...base, ok: false, status: key.status };
  try {
    const { model, chunks, info } = await orStreamText(
      { system: "أنت أداة اختبار. أجب بكلمة واحدة فقط.", contents: [{ role: "user", parts: [{ text: "اكتب: متصل" }] }], generationConfig: { maxOutputTokens: 256, temperature: 0 } },
      { budgetMs: 45_000, signal }
    );
    const firstByteMs = Date.now() - t0;
    let text = "";
    for await (const c of chunks) text += c;
    return { ...base, ok: true, status: status("ok", { code: info.servedModel || model }), model: info.servedModel || model, reply: text.trim().slice(0, 40), streamChunks: info.chunks, firstByteMs, totalMs: Date.now() - t0 };
  } catch (e) {
    const err = e instanceof AiError ? e : null;
    const st = err?.status ?? status("unknown", { code: (e as Error)?.name });
    const tried = err?.attempts.map((a) => `${a.model}: ${a.status.code ?? a.status.state}`).join(" · ");
    return { ...base, ok: false, status: { ...st, detail: [st.detail, tried].filter(Boolean).join(" — ") || undefined }, totalMs: Date.now() - t0 };
  }
}

/** للاختبارات فقط */
export function __resetOr() {
  catalog = null;
  providerBlock = null;
  modelTrips.clear();
}
