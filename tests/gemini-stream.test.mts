// المحلل الاستراتيجي: اختيار النماذج المتاحة فعلًا، البث، الردود الفارغة، واختبار الاتصال — بواجهة fetch وهمية.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-placeholder";
process.env.GEMINI_MODEL = "gemini-9.9-flash"; // نموذج غير موجود في قائمة المفتاح
delete process.env.GEMINI_FALLBACK_MODELS;
delete process.env.GEMINI_AUTO_FALLBACK;

const { streamText, testGemini, modelChain, AiError, __resetAi } = await import("../src/lib/ai/gemini");

const LISTED = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash-exp"];
let gen: string[] = [];
function mock(sse: (model: string) => string | Response) {
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (/\/models\?/.test(u)) return new Response(JSON.stringify({ models: LISTED.map((m) => ({ name: `models/${m}`, supportedGenerationMethods: ["generateContent"] })) }), { status: 200 });
    const m = decodeURIComponent(/models\/([^:]+):/.exec(u)?.[1] ?? "");
    gen.push(m);
    const r = sse(m);
    return typeof r === "string" ? new Response(r, { status: 200, headers: { "content-type": "text/event-stream" } }) : r;
  }) as typeof fetch;
}
const ev = (o: unknown) => `data: ${JSON.stringify(o)}\r\n\r\n`;
const req = { system: "s", contents: [{ role: "user" as const, parts: [{ text: "x" }] }] };

beforeEach(() => {
  gen = [];
  __resetAi();
});

test("سلسلة النماذج تتجاوز النموذج غير المتاح وتقتصر على Flash المجانية", async () => {
  mock(() => "");
  const chain = await modelChain();
  assert.deepEqual(chain, ["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
});

test("البث: تجميع الأجزاء وتجاهل أجزاء التفكير، والسطر الأخير بلا فاصل", async () => {
  mock(() => ev({ candidates: [{ content: { parts: [{ text: "تفكير", thought: true }, { text: "أهلًا " }] } }] }) + `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "بك" }] }, finishReason: "STOP" }] })}`);
  const { model, chunks, info } = await streamText(req);
  let t = "";
  for await (const c of chunks) t += c;
  assert.equal(model, "gemini-2.5-flash");
  assert.equal(t, "أهلًا بك");
  assert.equal(info.finishReason, "STOP");
  assert.deepEqual(gen, ["gemini-2.5-flash"]); // لم يُهدر طلب على النموذج غير المتاح
});

test("رد فارغ بسبب سياسة المحتوى ⇒ خطأ واضح بدل فقاعة فارغة", async () => {
  mock(() => ev({ promptFeedback: { blockReason: "SAFETY" } }));
  const { chunks } = await streamText(req);
  await assert.rejects(
    (async () => {
      for await (const _ of chunks) void _;
    })(),
    (e: unknown) => e instanceof AiError && /EMPTY_RESPONSE \(SAFETY\)/.test(e.status.code ?? "")
  );
});

test("اختبار الاتصال: ينجح ويعرض النموذج والبث دون أي مفتاح في النتيجة", async () => {
  mock(() => ev({ candidates: [{ content: { parts: [{ text: "متصل" }] }, finishReason: "STOP" }] }));
  const r = await testGemini();
  assert.equal(r.ok, true);
  assert.equal(r.model, "gemini-2.5-flash");
  assert.equal(r.primaryListed, false);
  assert.deepEqual(r.freeTierModels, ["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
  assert.ok(!JSON.stringify(r).includes("test-placeholder"));
});

test("اختبار الاتصال: الحصة المنتهية تظهر بالتفصيل لكل نموذج", async () => {
  mock(() => new Response('{"error":{"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded for metric generate_content_free_tier_requests, limit: PerDay"}}', { status: 429 }));
  const r = await testGemini();
  assert.equal(r.ok, false);
  assert.equal(r.status.state, "quota_exhausted");
  assert.match(r.status.detail ?? "", /gemini-2\.5-flash: .*gemini-2\.5-flash-lite: /);
});
