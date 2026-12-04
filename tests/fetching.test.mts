// آلية الجلب: عدد طلبات Google، الإيقاف عند الحد، تبديل خوادم Overpass، وقاطع Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { activityById } from "../src/lib/activities.ts";
import { executePlan, type NearbyFetcher, type RawPlace } from "../src/lib/providers/plan.ts";
import { status } from "../src/lib/status.ts";
import { blockDuration, nextPacificMidnight } from "../src/lib/providers/googleGuard.ts";

const cafe = activityById("cafe");
const places = (n: number): RawPlace[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `x${i}`, lat: 24.7, lng: 46.6, primaryType: "cafe", types: ["cafe"], rating: 4, ratingCount: 10, priceLevel: 1, businessStatus: "OPERATIONAL", mapsUri: null, address: null }));

function counting(handler: (n: number, types: string[], rank: string) => ReturnType<NearbyFetcher>) {
  let n = 0;
  const f: NearbyFetcher = (types, rank) => handler(++n, types, rank);
  return { f, calls: () => n };
}

test("أقل من 20 نتيجة ⇒ طلبان فقط (النشاط + المحيط)", async () => {
  const c = counting(async () => ({ ok: true, places: places(7) }));
  const r = await executePlan(cafe, c.f);
  assert.equal(r.ok, true);
  assert.equal(c.calls(), 2);
});

test("20 نتيجة ⇒ طلب «الأقرب» إضافي (3 كحد أقصى)", async () => {
  const c = counting(async (n) => ({ ok: true, places: places(n === 1 ? 20 : 5) }));
  await executePlan(cafe, c.f);
  assert.equal(c.calls(), 3);
});

test("بلوغ الحد في الطلب الأول ⇒ توقف فوري بعد طلب واحد", async () => {
  const c = counting(async () => ({ ok: false, status: status("quota_exhausted", { code: "RESOURCE_EXHAUSTED" }) }));
  const r = await executePlan(cafe, c.f);
  assert.equal(r.ok, false);
  assert.equal(c.calls(), 1);
});

test("تجاوز المعدل في الطلب الثاني ⇒ لا يُرسل طلب المحيط", async () => {
  const c = counting(async (n) => (n === 1 ? { ok: true, places: places(20) } : { ok: false, status: status("rate_limited") }));
  const r = await executePlan(cafe, c.f);
  assert.equal(c.calls(), 2);
  assert.equal(r.ok, true); // بيانات النشاط من الطلب الأول تبقى صالحة
  const fac = r.queries.find((q) => q.purpose === "facilities_a")!;
  assert.equal(fac.status.state, "rate_limited");
  assert.match(fac.status.code!, /لم يُرسل/);
});

test("الأنواع الإضافية المرفوضة تُتذكَّر ولا يتكرر الطلب المرفوض", async () => {
  const gym = activityById("gym");
  const reject = (types: string[]) => types.includes("fitness_center");
  const c1 = counting(async (_n, types) => (reject(types) ? { ok: false, status: status("unknown", { code: "INVALID_ARGUMENT", detail: "Unsupported type" }) } : { ok: true, places: [] }));
  await executePlan(gym, c1.f);
  const first = c1.calls();
  const c2 = counting(async (_n, types) => (reject(types) ? { ok: false, status: status("unknown", { code: "INVALID_ARGUMENT", detail: "Unsupported type" }) } : { ok: true, places: [] }));
  await executePlan(gym, c2.f);
  assert.ok(c2.calls() < first, `${c2.calls()} < ${first}`);
});

test("مدة إيقاف Google: الحصة اليومية حتى منتصف ليل المحيط الهادئ، والأخطاء العابرة بلا إيقاف", () => {
  const now = Date.parse("2026-12-04T10:00:00Z"); // 02:00 بتوقيت المحيط الهادئ
  assert.equal(nextPacificMidnight(new Date(now)) - now, 22 * 3600_000);
  assert.equal(blockDuration(status("quota_exhausted"), now), 22 * 3600_000);
  assert.equal(blockDuration(status("rate_limited", { retryAfterSec: 120 }), now), 120_000);
  assert.equal(blockDuration(status("outage"), now), null);
  assert.equal(blockDuration(status("timeout"), now), null);
});

test("Overpass: 504 من الخادم الأول ⇒ نجاح من الثاني، ثم تخطي الأول أثناء التهدئة", async () => {
  process.env.OVERPASS_URLS = "https://a.example/api/interpreter,https://b.example/api/interpreter";
  const { fetchOsm, classifyOverpass } = await import("../src/lib/providers/osm.ts");
  const hits: string[] = [];
  globalThis.fetch = (async (url: string | URL) => {
    const host = new URL(String(url)).host;
    hits.push(host);
    return host === "a.example" ? new Response("<html>504 Gateway Timeout</html>", { status: 504 }) : new Response(JSON.stringify({ elements: [] }), { status: 200 });
  }) as typeof fetch;
  const r1 = await fetchOsm(cafe, { lat: 24.7, lng: 46.6 }, 1000);
  assert.equal(r1.ok, true);
  assert.equal(r1.ok && r1.server, "b.example");
  assert.deepEqual(hits, ["a.example", "b.example"]);
  hits.length = 0;
  const r2 = await fetchOsm(cafe, { lat: 24.8, lng: 46.7 }, 1000); // استعلام مختلف (لا ذاكرة مؤقتة)
  assert.equal(r2.ok, true);
  assert.deepEqual(hits, ["b.example"]); // a في فترة تهدئة
  assert.match(r2.attempts[0].code, /تهدئة/);

  // ذاكرة مؤقتة: نفس الاستعلام لا يرسل طلبًا
  hits.length = 0;
  const r3 = await fetchOsm(cafe, { lat: 24.8, lng: 46.7 }, 1000);
  assert.equal(r3.ok && r3.cached, true);
  assert.equal(hits.length, 0);

  const s429 = classifyOverpass(429, "rate_limited", "45");
  assert.equal(s429.state, "rate_limited");
  assert.equal(s429.retryAfterSec, 45);
  assert.match(s429.code!, /429 Too Many Requests/);
  assert.match(classifyOverpass(504, "", null).code!, /504 Gateway Timeout/);
});

test("Overpass: فشل كل الخوادم ⇒ سبب كل خادم في التفاصيل", async () => {
  process.env.OVERPASS_URLS = "https://c.example/api/interpreter,https://d.example/api/interpreter";
  const { fetchOsm } = await import("../src/lib/providers/osm.ts");
  globalThis.fetch = (async (url: string | URL) => {
    const host = new URL(String(url)).host;
    if (host === "c.example") return new Response("rate_limited", { status: 429, headers: { "retry-after": "30" } });
    throw Object.assign(new Error("getaddrinfo ENOTFOUND"), { name: "TypeError" });
  }) as typeof fetch;
  const r = await fetchOsm(cafe, { lat: 21.5, lng: 39.2 }, 500);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.status.code!, /فشلت كل خوادم Overpass \(2\)/);
    assert.match(r.status.detail!, /c\.example: HTTP 429/);
    assert.match(r.status.detail!, /d\.example:/);
  }
});
