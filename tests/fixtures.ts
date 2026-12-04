// بيانات اختبار معزولة — لا تُستورد أبدًا من كود التطبيق.
import { offset } from "../src/lib/geo";
import type { Dataset, PlaceRecord, PlaceRole } from "../src/lib/types";
import { GOOGLE_FIELDS, OSM_FIELDS } from "../src/lib/providers/normalize";
import { status } from "../src/lib/status";

export const CENTER = { lat: 24.7136, lng: 46.6753 };

export function rec(i: number, role: PlaceRole, dist: number, bearing: number, rating: number | null = null, count: number | null = null): PlaceRecord {
  return {
    id: `t:${i}`, source: "google-server", name: `منشأة ${i}`, location: offset(CENTER, dist, bearing),
    primaryType: "cafe", types: ["cafe"], rating, ratingCount: count, priceLevel: 2, businessStatus: "OPERATIONAL",
    mapsUri: null, address: null, distanceM: dist, bearingDeg: bearing, role,
  };
}

export function dataset(records: PlaceRecord[], provider: Dataset["provider"] = "google-server", radiusM = 1000): Dataset {
  return {
    provider, retrievedAt: new Date().toISOString(), center: CENTER, radiusM, activityId: "cafe", records,
    queries: [
      { purpose: "competitors_popular", status: status(records.length ? "ok" : "empty"), returned: records.length, capped: false, limit: 20 },
      { purpose: "facilities_a", status: status("ok"), returned: 0, capped: false, limit: 20 },
    ],
    fields: provider === "osm" ? OSM_FIELDS : GOOGLE_FIELDS, failedProviders: [],
  };
}
