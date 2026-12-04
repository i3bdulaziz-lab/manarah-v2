import "server-only";
// Places API (New) — Web Service. يتطلب GOOGLE_MAPS_API_KEY من جهة الخادم.
import { cleanEnv } from "../env";
import { classifyFetchError, classifyGoogleError } from "../status";
import type { LatLng } from "../types";
import { numOrNull, priceToNumber, type FetchResult, type NearbyFetcher, type RawPlace } from "./plan";

const BASE = "https://places.googleapis.com/v1";
export const serverGoogleKey = () => cleanEnv(process.env["GOOGLE_MAPS_API_KEY"]);

// الحقول المطلوبة فعليًا للتحليل فقط (لا صور ولا مراجعات نصية)
const FIELDS = [
  "id",
  "displayName",
  "location",
  "primaryType",
  "types",
  "rating",
  "userRatingCount",
  "priceLevel",
  "businessStatus",
  "googleMapsUri",
  "shortFormattedAddress",
];

interface ApiPlace {
  id: string;
  displayName?: { text?: string };
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  types?: string[];
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  businessStatus?: string;
  googleMapsUri?: string;
  shortFormattedAddress?: string;
}

const toRaw = (p: ApiPlace): RawPlace | null =>
  p.location
    ? {
        id: p.id,
        name: p.displayName?.text ?? null,
        lat: p.location.latitude,
        lng: p.location.longitude,
        primaryType: p.primaryType ?? null,
        types: p.types ?? [],
        rating: numOrNull(p.rating),
        ratingCount: numOrNull(p.userRatingCount),
        priceLevel: priceToNumber(p.priceLevel),
        businessStatus: p.businessStatus ?? null,
        mapsUri: p.googleMapsUri ?? null,
        address: p.shortFormattedAddress ?? null,
      }
    : null;

async function post(path: string, body: unknown, fieldMask: string, timeoutMs = 12000): Promise<{ ok: true; json: unknown } | { ok: false; res: FetchResult }> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": serverGoogleKey(), "X-Goog-FieldMask": fieldMask },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, res: { ok: false, status: classifyGoogleError(res.status, text, res.headers.get("retry-after")) } };
    return { ok: true, json: JSON.parse(text || "{}") };
  } catch (e) {
    return { ok: false, res: { ok: false, status: classifyFetchError(e) } };
  }
}

export function serverNearbyFetcher(center: LatLng, radiusM: number): NearbyFetcher {
  return async (types, rank) => {
    const r = await post(
      "/places:searchNearby",
      {
        includedTypes: types,
        maxResultCount: 20,
        rankPreference: rank,
        languageCode: "ar",
        regionCode: "SA",
        locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: radiusM } },
      },
      FIELDS.map((f) => `places.${f}`).join(",")
    );
    if (!r.ok) return r.res;
    const places = ((r.json as { places?: ApiPlace[] }).places ?? []).map(toRaw).filter((p): p is RawPlace => !!p);
    return { ok: true, places };
  };
}

export async function serverTextSearch(query: string, bias: LatLng | null) {
  const r = await post(
    "/places:searchText",
    {
      textQuery: query,
      languageCode: "ar",
      regionCode: "SA",
      pageSize: 5,
      ...(bias ? { locationBias: { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 50000 } } } : {}),
    },
    "places.id,places.displayName,places.location,places.shortFormattedAddress"
  );
  if (!r.ok) return r.res.ok ? null : { ok: false as const, status: r.res.status };
  const places = ((r.json as { places?: ApiPlace[] }).places ?? []).filter((p) => p.location);
  return {
    ok: true as const,
    results: places.map((p) => ({
      label: p.displayName?.text ?? query,
      detail: p.shortFormattedAddress ?? "",
      location: { lat: p.location!.latitude, lng: p.location!.longitude },
    })),
  };
}
