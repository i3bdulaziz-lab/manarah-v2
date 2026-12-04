// تحويل نتائج المزوّدين إلى سجلات موحّدة + إزالة التكرار بالمعرّف.
import { FACILITY_GROUPS, TRANSIT, allTypes, facilityKindOf, type Activity } from "../activities";
import { bearingDeg, haversineM } from "../geo";
import type { FieldSupport, LatLng, PlaceRecord, ProviderId, QueryPurpose } from "../types";
import type { RawPlace } from "./plan";
import type { OsmElement } from "./osm-types";
import { matchesTags } from "./osm-types";

const ORDER: Record<PlaceRecord["role"], number> = { direct: 0, indirect: 1, facility: 2, transit: 3 };

function cleanName(n: string | null | undefined): string {
  // تنقية الاسم (يُعامل كمحتوى غير موثوق): إزالة أسطر جديدة ورموز تحكم واختصاره
  return (n ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
}

export function fromGoogle(
  results: { purpose: QueryPurpose; places: RawPlace[] }[],
  activity: Activity,
  center: LatLng,
  radiusM: number,
  provider: ProviderId
): PlaceRecord[] {
  const types = new Set(allTypes(activity));
  const byId = new Map<string, PlaceRecord>();
  for (const { purpose, places } of results) {
    for (const p of places) {
      const location = { lat: p.lat, lng: p.lng };
      const distanceM = haversineM(center, location);
      if (distanceM > radiusM * 1.02) continue;
      let role: PlaceRecord["role"];
      if (purpose.startsWith("competitors")) role = p.primaryType && types.has(p.primaryType) ? "direct" : "indirect";
      else if (purpose === "transit") role = "transit";
      else role = "facility";
      const rec: PlaceRecord = {
        id: `g:${p.id}`,
        source: provider,
        name: cleanName(p.name),
        location,
        primaryType: p.primaryType,
        types: p.types,
        rating: p.rating,
        ratingCount: p.ratingCount,
        priceLevel: p.priceLevel,
        businessStatus: p.businessStatus,
        mapsUri: p.mapsUri,
        address: p.address ? cleanName(p.address) : null,
        distanceM: Math.round(distanceM),
        bearingDeg: Math.round(bearingDeg(center, location)),
        role,
        ...(role === "facility" ? { facilityKind: facilityKindOf(p.types) } : {}),
      };
      const prev = byId.get(rec.id);
      if (!prev || ORDER[rec.role] < ORDER[prev.role]) byId.set(rec.id, rec);
    }
  }
  return [...byId.values()].sort((a, b) => a.distanceM - b.distanceM);
}

export function fromOsm(elements: OsmElement[], activity: Activity, center: LatLng, radiusM: number): PlaceRecord[] {
  const facilitySpecs = FACILITY_GROUPS.flatMap((g) => g.osm);
  const byId = new Map<string, PlaceRecord>();
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    const tags = el.tags ?? {};
    let role: PlaceRecord["role"] | null = null;
    if (matchesTags(tags, activity.osm)) role = "direct";
    else if (matchesTags(tags, TRANSIT.osm)) role = "transit";
    else if (matchesTags(tags, facilitySpecs)) {
      // دور العبادة: نكتفي بالمساجد
      if (tags.amenity === "place_of_worship" && tags.religion && tags.religion !== "muslim") continue;
      role = "facility";
    }
    if (!role) continue;
    const location = { lat, lng: lon };
    const distanceM = haversineM(center, location);
    if (distanceM > radiusM * 1.02) continue;
    const id = `osm:${el.type}/${el.id}`;
    const rec: PlaceRecord = {
      id,
      source: "osm",
      name: cleanName(tags["name:ar"] || tags.name || tags["name:en"]),
      location,
      primaryType: Object.entries(tags).find(([k]) => ["amenity", "shop", "leisure", "tourism", "office", "highway", "railway", "public_transport"].includes(k))?.join("=") ?? null,
      types: [],
      rating: null,
      ratingCount: null,
      priceLevel: null,
      businessStatus: null,
      mapsUri: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      address: [tags["addr:street"], tags["addr:city"]].filter(Boolean).join("، ") || null,
      distanceM: Math.round(distanceM),
      bearingDeg: Math.round(bearingDeg(center, location)),
      role,
      ...(role === "facility" ? { facilityKind: facilityKindOf([], tags) } : {}),
    };
    if (!byId.has(id)) byId.set(id, rec);
  }
  return [...byId.values()].sort((a, b) => a.distanceM - b.distanceM);
}

export const GOOGLE_FIELDS: FieldSupport = { rating: true, ratingCount: true, priceLevel: true, businessStatus: true };
export const OSM_FIELDS: FieldSupport = { rating: false, ratingCount: false, priceLevel: false, businessStatus: false };
