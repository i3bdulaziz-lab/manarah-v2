// تعدد المزودين: Gemini أساسي ← OpenRouter احتياطي بنماذج مجانية فقط — بواجهة fetch وهمية (لا مفاتيح حقيقية).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-placeholder";
process.env.GEMINI_MODEL = "gemini-x-flash";
process.env.GEMINI_AUTO_FALLBACK = "false";
delete process.env.GEMINI_FALLBACK_MODELS;
process.env.OPENROUTER_API_KEY = "test-or-placeholder";
delete process.env.OPENROUTER_MODELS;

const { isStrictlyFree, rankFree, __resetOr, orBlocked } = await import("../src/lib/ai/openrouter");
const { streamChat, AllProvidersFailed, __resetRouter, geminiBlocked } = await import("../src/lib/ai/router");
const { __resetAi } = await import("../src/lib/ai/gemini");

const zero = { prompt: "0", completion: "0", request: "0", image: "0" };
const CATALOG = [
  { id: "openai/gpt-5", context_length: 400000, pricing: { prompt: "0.00000125", completion: "0.00001" } },
  { id: "deepseek/deepseek-v4:free", context_length: 128000, pricing: { ...zero, completion: "0.000001" } }, // ":free" لكنه غير صفري ⇒ مرفوض
  { id: "openrouter/auto", context_length: 2000000, pricing: { prompt: "-1", completion: "-1" } },
  { id: "meta-llama/llama-4-maverick:free", context_length: 128000, pricing: zero },
  { id: "deepseek/deepseek-r1:free", context_length: 160000, pricing: zero },
  { id: "qwen/qwen3-235b-a22b:free", context_length: 131072, pricing: zero },
  { id: "z-ai/glm-4.5-air:free", context_length: 131072, pricing: zero },
  { id: "deepseek/deepseek-chat-v3:free", context_length: 163840, pricing: zero },
  { id: "tiny/model-1b:free", context_length: 4096, pricing: zero }, // سياق قصير
  { id: "google/gemma-3-27b-it:free", context_length: 96000, pricing: zero, architecture: { output_modalities: ["text"] } },
];

type Hit = { url: string; body?: any };
let hits: Hit[] = [];
let gemini: () => Response = () => new Response("", { status: 500 });
let or: (model: string, n: number) => Response = () => new Response("", { status: 500 });
const sse = (lines: string[]) => new Response(lines.join("\n") + "\n", { status: 200, headers: { "content-type": "text/event-stream" } });

globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  hits.push({ url: u, body });
  if (u.endsWith("/api/v1/models")) return new Response(JSON.stringify({ data: CATALOG }), { status: 200 });
  if (u.endsWith("/api/v1/key")) return new Response(JSON.stringify({ data: { is_free_tier: true } }), { status: 200 });
  if (u.includes("openrouter.ai/api/v1/chat/completions")) return or(body.model, hits.filter((h) => h.url.includes("chat/completions")).length);
  if (u.includes("generativelanguage")) return gemini();
  throw new Error("unexpected " + u);
}) as typeof fetch;

const req = {
  system: "SYS",
  contents: [
    { role: "user" as const, parts: [{ text: "بيانات الجلسة: X" }] },
    { role: "model" as const, parts: [{ text: "استلمت" }] },
    { role: "user" as const, parts: [{ text: "سؤال سابق" }] },
    { role: "model" as const, parts: [{ text: "رد سابق من Gemini" }] },
    { role: "user" as const, parts: [{ text: "السؤال الحالي" }] },
  ],
};
const quota = () => new Response('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for metric generate_content_free_tier_requests, limit: PerDay"}}', { status: 429 });
const orOk = (model: string) =>
  sse([": OPENROUTER PROCESSING", "", `data: ${JSON.stringify({ model, choices: [{ delta: { content: "رد " } }] })}`, `data: ${JSON.stringify({ model, choices: [{ delta: { content: "احتياطي" }, finish_reason: "stop" }] })}`, "data: [DONE]"]);
const drain = async (g: AsyncGenerator<string>) => {
  let t = "";
  for await (const c of g) t += c;
  return t;
};

beforeEach(() => {
  hits = [];
  __resetOr();
  __resetRouter();
  __resetAi();
});

test("منع صارم للمدفوع: لا يُقبل إلا :free بأسعار صفرية كاملة وسياق كافٍ، والصينية أولًا", () => {
  const free = CATALOG.filter(isStrictlyFree).map((m) => m.id);
  assert.ok(!free.includes("openai/gpt-5"));
  assert.ok(!free.includes("deepseek/deepseek-v4:free"));
  assert.ok(!free.includes("openrouter/auto"));
  assert.ok(!free.includes("tiny/model-1b:free"));
  const ranked = rankFree(CATALOG.filter(isStrictlyFree));
  assert.deepEqual(ranked.slice(0, 4), ["deepseek/deepseek-chat-v3:free", "qwen/qwen3-235b-a22b:free", "z-ai/glm-4.5-air:free", "deepseek/deepseek-r1:free"]);
  assert.ok(ranked.indexOf("meta-llama/llama-4-maverick:free") > ranked.indexOf("z-ai/glm-4.5-air:free"));
});

test("حصة Gemini منتهية ⇒ OpenRouter تلقائيًا بنفس السياق والمحادثة، مع سقف سعر صفري", async () => {
  gemini = quota;
  or = (m) => orOk(m);
  const s = await streamChat(req);
  assert.equal(s.provider, "openrouter");
  assert.equal(await drain(s.chunks), "رد احتياطي");
  assert.equal(s.failures[0].provider, "gemini");
  assert.equal(s.failures[0].status.state, "quota_exhausted");
  const call = hits.find((h) => h.url.includes("chat/completions"))!;
  assert.match(call.body.model, /:free$/);
  assert.deepEqual(call.body.provider.max_price, { prompt: 0, completion: 0 });
  assert.equal(call.body.models, undefined); // لا توجيه تلقائي لنماذج أخرى
  assert.deepEqual(
    call.body.messages.map((m: any) => [m.role, m.content]),
    [["system", "SYS"], ["user", "بيانات الجلسة: X"], ["assistant", "استلمت"], ["user", "سؤال سابق"], ["assistant", "رد سابق من Gemini"], ["user", "السؤال الحالي"]]
  );
  // لا تتكرر طلبات Gemini بعد انتهاء الحصة
  assert.ok(geminiBlocked());
  hits = [];
  const s2 = await streamChat(req);
  await drain(s2.chunks);
  assert.equal(hits.filter((h) => h.url.includes("generativelanguage")).length, 0);
  assert.match(s2.failures[0].status.code ?? "", /لم يُرسل أي طلب/);
});

test("نموذج مجاني مزدحم ⇒ النموذج المجاني التالي؛ والحصة اليومية لـ OpenRouter ⇒ توقف فوري بلا طلبات لاحقة", async () => {
  gemini = quota;
  or = (m, n) => (n === 1 ? new Response('{"error":{"code":429,"message":"deepseek is temporarily rate-limited upstream"}}', { status: 429 }) : orOk(m));
  const s = await streamChat(req);
  await drain(s.chunks);
  const models = hits.filter((h) => h.url.includes("chat/completions")).map((h) => h.body.model);
  assert.equal(models.length, 2);
  assert.notEqual(models[0], models[1]);

  __resetOr();
  hits = [];
  or = () => new Response('{"error":{"code":429,"message":"Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day"}}', { status: 429 });
  await assert.rejects(streamChat(req), (e: unknown) => {
    assert.ok(e instanceof AllProvidersFailed);
    assert.equal(e.status.state, "quota_exhausted");
    assert.ok((e.status.retryAfterSec ?? 0) > 0); // كل المزودين موقوفون ⇒ موعد استئناف للمتصفح
    assert.match(e.status.detail ?? "", /Gemini — .*‖ OpenRouter — /);
    return true;
  });
  assert.equal(hits.filter((h) => h.url.includes("chat/completions")).length, 1); // طلب واحد فقط ثم توقف
  assert.ok(orBlocked());
  hits = [];
  await assert.rejects(streamChat(req));
  assert.equal(hits.filter((h) => h.url.includes("chat/completions") || h.url.includes("generativelanguage")).length, 0);
});

test("رد Gemini فارغ ⇒ انتقال قبل عرض أي نص؛ وخطأ أثناء بث OpenRouter يظهر بوضوح", async () => {
  gemini = () => sse([`data: ${JSON.stringify({ promptFeedback: { blockReason: "OTHER" } })}`]);
  or = (m) => orOk(m);
  const s = await streamChat(req);
  assert.equal(s.provider, "openrouter");
  assert.match(s.failures[0].status.code ?? "", /EMPTY_RESPONSE/);

  __resetRouter();
  __resetOr();
  gemini = quota;
  or = (m) => sse([`data: ${JSON.stringify({ model: m, choices: [{ delta: { content: "جزء" } }] })}`, `data: ${JSON.stringify({ error: { code: 502, message: "Provider disconnected" }, choices: [{ delta: { content: "" }, finish_reason: "error" }] })}`]);
  const s2 = await streamChat(req);
  await assert.rejects(drain(s2.chunks), /outage/);
});

test("Gemini يعمل ⇒ لا طلب إلى OpenRouter إطلاقًا", async () => {
  gemini = () => sse([`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "مرحبا" }] }, finishReason: "STOP" }] })}`]);
  const s = await streamChat(req);
  assert.equal(s.provider, "gemini");
  assert.equal(await drain(s.chunks), "مرحبا");
  assert.equal(hits.filter((h) => h.url.includes("openrouter")).length, 0);
});
