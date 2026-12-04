// قواعد العدد الرئيسي: داخل الدائرة فقط، مطابقة النوع الأساسي، وإزالة التكرار.
import { test } from "node:test";
import assert from "node:assert/strict";
import { activityById } from "../src/lib/activities";
import { offset } from "../src/lib/geo";
import { fromGoogle, mergeNearDuplicates } from "../src/lib/providers/normalize";
import type { RawPlace } from "../src/lib/providers/plan";
import { CENTER, rec } from "./fixtures";

const cafe = activityById("cafe");
const raw = (id: string, dist: number, primaryType: string | null, name = `اسم ${id}`, bearing = 45): RawPlace => {
  const p = offset(CENTER, dist, bearing);
  return { id, name, lat: p.lat, lng: p.lng, primaryType, types: primaryType ? [primaryType] : [], rating: 4.2, ratingCount: 50, priceLevel: 2, businessStatus: "OPERATIONAL", mapsUri: null, address: null };
};

test("داخل الدائرة فقط: منشأة على 1010 م تُستبعد من نطاق 1000 م", () => {
  const r = fromGoogle([{ purpose: "competitors_popular", places: [raw("a", 990, "cafe"), raw("b", 1010, "cafe")] }], cafe, CENTER, 1000, "google-server");
  assert.deepEqual(r.map((x) => x.id), ["g:a"]);
});

test("نفس المعرّف من طلبين يُحتسب مرة واحدة", () => {
  const p = raw("a", 300, "cafe");
  const r = fromGoogle([{ purpose: "competitors_popular", places: [p] }, { purpose: "competitors_nearest", places: [p] }], cafe, CENTER, 1000, "google-server");
  assert.equal(r.filter((x) => x.role === "direct").length, 1);
});

test("نوع أساسي مختلف ⇒ «ذات صلة» وليس محتسبًا؛ والمطابق من طلب آخر يُحتسب", () => {
  const r = fromGoogle(
    [
      { purpose: "competitors_popular", places: [raw("hotel", 300, "hotel"), raw("c1", 200, "coffee_shop")] },
      { purpose: "facilities_a", places: [raw("c2", 400, "cafe")] },
    ],
    cafe, CENTER, 1000, "google-server"
  );
  const role = (id: string) => r.find((x) => x.id === id)!.role;
  assert.equal(role("g:hotel"), "indirect");
  assert.equal(role("g:c1"), "direct");
  assert.equal(role("g:c2"), "direct");
});

test("إدراج مكرر: نفس الاسم (مع اختلاف الهمزة/التاء) على بعد ≤ 30 م يُدمج", () => {
  const a = { ...rec(1, "direct", 300, 10, 4.5, 500), name: "مقهى الأصالة" };
  const b = { ...rec(2, "direct", 300, 10, 4.1, 3), name: "مقهي الاصاله", location: offset(a.location, 12, 90) };
  const out = mergeNearDuplicates([a, b]);
  assert.equal(out.length, 1);
  assert.equal(out[0].ratingCount, 500); // يُبقى الأكثر تقييمات
});

test("فرعان بنفس الاسم في موقعين متباعدين لا يُدمجان", () => {
  const a = { ...rec(1, "direct", 300, 10), name: "مقهى X" };
  const b = { ...rec(2, "direct", 800, 200), name: "مقهى X" };
  assert.equal(mergeNearDuplicates([a, b]).length, 2);
});

test("كل الأنشطة لها اسم جمع معرّف وصيغة مفرد", async () => {
  const { ACTIVITIES } = await import("../src/lib/activities");
  for (const x of ACTIVITIES) assert.ok(x.label && x.singular, x.id);
  assert.equal(activityById("gym").label, "الأندية الرياضية");
  assert.equal(activityById("pharmacy").label, "الصيدليات");
});
