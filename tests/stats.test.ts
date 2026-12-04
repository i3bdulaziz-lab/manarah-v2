import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStats, metricByKey } from "../src/lib/stats";
import { computeSuitability } from "../src/lib/suitability";
import { haversineM, parseCoordinates } from "../src/lib/geo";
import { CENTER, dataset, rec } from "./fixtures";

test("haversine: 1 درجة عرض ≈ 111.2 كم", () => {
  const d = haversineM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
  assert.ok(Math.abs(d - 111195) < 50);
});

test("parseCoordinates يقبل الأرقام العربية والفواصل", () => {
  assert.deepEqual(parseCoordinates("٢٤٫٧١, ٤٦٫٦٧"), { lat: 24.71, lng: 46.67 });
  assert.deepEqual(parseCoordinates("24.7, 46.6"), { lat: 24.7, lng: 46.6 });
  assert.equal(parseCoordinates("حي العليا"), null);
});

test("مجموعة فارغة: القيم null وليست أصفارًا مختلقة", () => {
  const s = computeStats(dataset([]));
  assert.equal(metricByKey(s, "competitors_detected")!.value, 0); // العدد المرصود فعلًا صفر
  assert.equal(metricByKey(s, "avg_rating")!.value, null);
  assert.equal(metricByKey(s, "weighted_rating")!.value, null);
  assert.equal(metricByKey(s, "nearest_competitor")!.value, null);
  assert.equal(metricByKey(s, "clustering_index")!.value, null);
});

test("التقييم الموزون والكثافة", () => {
  const recs = [rec(1, "direct", 100, 0, 4.0, 100), rec(2, "direct", 300, 90, 5.0, 300), rec(3, "indirect", 500, 180, null, null)];
  const s = computeStats(dataset(recs));
  // العدد الرئيسي = المطابقة فقط؛ «ذات الصلة» تُعدّ منفصلة ولا تدخل في المؤشرات
  assert.equal(metricByKey(s, "competitors_detected")!.value, 2);
  assert.equal(metricByKey(s, "competitors_indirect")!.value, 1);
  assert.equal(metricByKey(s, "weighted_rating")!.value, 4.75);
  assert.equal(metricByKey(s, "nearest_competitor")!.value, 100);
  const dens = metricByKey(s, "competitor_density")!.value!;
  assert.ok(Math.abs(dens - 2 / Math.PI) < 0.06);
  // التسميات باسم النشاط
  assert.equal(metricByKey(s, "competitors_detected")!.label, "المقاهي المرصودة");
  assert.equal(metricByKey(s, "nearest_competitor")!.label, "أقرب مقهى");
});

test("كل مؤشر يحمل معادلة ومصدرًا وحدودًا", () => {
  const s = computeStats(dataset([rec(1, "direct", 100, 0, 4.2, 30)]));
  for (const m of s.metrics) {
    assert.ok(m.formula && m.source && m.limitation && m.interpretation, m.key);
  }
});

test("الملاءمة: بيانات غير كافية ⇒ لا رقم", () => {
  const d = dataset([rec(1, "direct", 100, 0, 4.2, 30)]);
  const r = computeSuitability(d, computeStats(d));
  assert.equal(r.status, "insufficient");
  assert.equal(r.total, null);
  assert.ok(r.reasons.length > 0);
});

test("الملاءمة: بيانات كافية ⇒ رقم بين 0 و100 مع أبعاد مفسّرة", () => {
  const recs = Array.from({ length: 8 }, (_, i) => rec(i, i % 3 ? "direct" : "indirect", 150 + i * 90, i * 45, 3.8 + (i % 5) * 0.2, 40 + i * 10));
  recs.push(rec(100, "facility", 300, 10), rec(101, "transit", 200, 200));
  const d = dataset(recs);
  const r = computeSuitability(d, computeStats(d));
  assert.equal(r.status, "ok");
  assert.ok(r.total! >= 0 && r.total! <= 100);
  assert.ok(r.dimensions.every((x) => x.rationale));
});

test("OSM: لا تقييمات ⇒ بُعد الجودة غير متوفر وليس صفرًا", () => {
  const recs = Array.from({ length: 6 }, (_, i) => ({ ...rec(i, "direct", 200 + i * 100, i * 60), source: "osm" as const }));
  const d = dataset(recs, "osm");
  const s = computeStats(d);
  assert.equal(metricByKey(s, "avg_rating")!.value, null);
  const r = computeSuitability(d, s);
  assert.equal(r.dimensions.find((x) => x.key === "quality")!.score, null);
  void CENTER;
});
