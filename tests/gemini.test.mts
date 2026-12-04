// اختبارات مرونة Gemini بواجهة fetch وهمية — لا اتصال حقيقي ولا مفاتيح حقيقية.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-placeholder";
process.env.GEMINI_MODEL = "gemini-primary";
process.env.GEMINI_FALLBACK_MODELS = "gemini-backup";
process.env.GEMINI_AUTO_FALLBACK = "false";

const { generateJson, AiError, LIMITS, __resetAi } = await import("../src/lib/ai/gemini");
LIMITS.totalBudgetMs = 60_000;

type Call = { model: string };
let calls: Call[] = [];
function mockFetch(handler: (model: string, n: number) => Response) {
  globalThis.fetch = (async (url: string | URL) => {
    const m = /models\/([^:]+):/.exec(String(url))?.[1] ?? "";
    calls.push({ model: m });
    return handler(decodeURIComponent(m), calls.filter((c) => c.model === m).length);
  }) as typeof fetch;
}
const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }), { status: 200 });
const err = (code: number, body = "{}", headers: Record<string, string> = {}) => new Response(body, { status: code, headers });
const req = { system: "s", contents: [{ role: "user" as const, parts: [{ text: "x" }] }] };

beforeEach(() => {
  calls = [];
  __resetAi();
});

test("نجاح مباشر", async () => {
  mockFetch(() => ok());
  const r = await generateJson(req);
  assert.deepEqual(r.data, { a: 1 });
  assert.equal(r.model, "gemini-primary");
});

test("503 ثم نجاح على نفس النموذج (إعادة محاولة بتراجع)", async () => {
  mockFetch((m, n) => (n === 1 ? err(503, "overloaded") : ok()));
  const r = await generateJson(req);
  assert.equal(r.model, "gemini-primary");
  assert.equal(calls.length, 2);
});

test("نموذج غير موجود ⇒ الانتقال للنموذج الاحتياطي", async () => {
  mockFetch((m) => (m === "gemini-primary" ? err(404, "model not found") : ok()));
  const r = await generateJson(req);
  assert.equal(r.model, "gemini-backup");
});

test("الحصة اليومية ⇒ لا إعادة محاولة على نفس النموذج", async () => {
  mockFetch((m) => (m === "gemini-primary" ? err(429, "Quota exceeded ... PerDay") : ok()));
  const r = await generateJson(req);
  assert.equal(r.model, "gemini-backup");
  assert.equal(calls.filter((c) => c.model === "gemini-primary").length, 1);
});

test("مفتاح غير صالح ⇒ توقف فوري بلا إعادة محاولة", async () => {
  mockFetch(() => err(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}'));
  await assert.rejects(generateJson(req), (e: unknown) => e instanceof AiError && e.status.state === "invalid_credentials");
  assert.equal(calls.length, 1);
});

test("Retry-After قصير ⇒ انتظار ثم نجاح", async () => {
  mockFetch((m, n) => (n === 1 ? err(429, "rate", { "retry-after": "1" }) : ok()));
  const r = await generateJson(req);
  assert.equal(r.model, "gemini-primary");
});
