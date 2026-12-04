import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyGoogleError, sanitize } from "../src/lib/status";
import { validateInsights } from "../src/lib/ai/validate";

test("تصنيف أخطاء Google", () => {
  assert.equal(classifyGoogleError(400, '{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}').state, "invalid_credentials");
  assert.equal(classifyGoogleError(403, '{"error":{"message":"Requests from referer x are blocked."}}').state, "unauthorized");
  assert.equal(classifyGoogleError(403, '{"error":{"details":[{"reason":"SERVICE_DISABLED"}]}}').state, "not_configured");
  assert.equal(classifyGoogleError(429, "Quota exceeded for quota metric ... PerDay").state, "quota_exhausted");
  const rl = classifyGoogleError(429, "Resource has been exhausted", "5");
  assert.equal(rl.state, "rate_limited");
  assert.equal(rl.retryAfterSec, 5);
  assert.equal(classifyGoogleError(503, "overloaded").state, "outage");
  assert.equal(classifyGoogleError(404, "model not found").state, "unsupported");
});

test("sanitize يحذف المفاتيح والروابط", () => {
  const fakeKey = "AIza" + "X".repeat(35); // مفتاح وهمي يُبنى وقت التشغيل
  const out = sanitize(`bad key ${fakeKey} at https://x.com/?key=abc`);
  assert.ok(!out.includes("AIza"));
  assert.ok(!out.includes("https://"));
});

test("validateInsights يحذف العناصر بلا دليل صالح", () => {
  const r = validateInsights(
    {
      executiveSummary: "ملخص",
      observations: [{ text: "أ", evidence: ["avg_rating"] }, { text: "ب", evidence: ["invented_metric"] }, { text: "ج", evidence: [] }],
      opportunities: [], risks: [], recommendations: [], hypotheses: [{ text: "ف", howToVerify: "زيارة" }],
    },
    ["avg_rating"]
  )!;
  assert.equal(r.observations.length, 1);
  assert.equal(r.observations[0].text, "أ");
  assert.equal(r.hypotheses.length, 1);
  assert.equal(validateInsights("نص", ["x"]), null);
});
