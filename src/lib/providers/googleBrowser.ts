"use client";
// Places API (New) عبر مكتبة places في Maps JavaScript API (من المتصفح بمفتاح المتصفح).
// تُستخدم عندما لا يتوفر مفتاح خادم، أو عند رفض الخادم — وتعمل فقط إذا كان المفتاح مفعّلًا له Places API (New).
import { classifyFetchError, sanitize, status } from "../status";
import type { LatLng, ServiceState, ServiceStatus } from "../types";
import { numOrNull, priceToNumber, type NearbyFetcher, type RawPlace } from "./plan";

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
  "googleMapsURI",
  "shortFormattedAddress",
];

export const browserPlacesAvailable = () =>
  typeof window !== "undefined" && typeof window.google?.maps?.importLibrary === "function";

async function placesLib() {
  return (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
}

/** تصنيف أخطاء MapsRequestError / MapsServerError / MapsNetworkError */
export function classifyBrowserError(e: unknown): ServiceStatus {
  const err = e as { code?: string; message?: string; name?: string };
  const code = String(err?.code ?? "");
  const msg = String(err?.message ?? "");
  const all = `${code} ${msg}`;
  if (!code && !msg) return classifyFetchError(e);
  let state: ServiceState;
  if (/API_KEY_INVALID|InvalidKey|API key not valid/i.test(all)) state = "invalid_credentials";
  else if (/BILLING|billing/i.test(all)) state = "billing";
  else if (/not been used|is disabled|SERVICE_DISABLED|ApiNotActivated/i.test(all)) state = "not_configured";
  else if (/PERMISSION_DENIED|REQUEST_DENIED|referer|referrer|not authorized/i.test(all)) state = "unauthorized";
  else if (/RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota/i.test(all)) state = /day|daily/i.test(all) ? "quota_exhausted" : "rate_limited";
  else if (/UNAVAILABLE|UNKNOWN_ERROR|INTERNAL|5\d\d/i.test(all)) state = "outage";
  else if (/DEADLINE|timeout/i.test(all)) state = "timeout";
  else if (/INVALID_ARGUMENT|INVALID_REQUEST/i.test(all)) state = "unknown";
  else if (/network|Failed to fetch/i.test(all)) state = "network";
  else state = "unknown";
  return status(state, { code: sanitize(code || err?.name || "MapsError", 60) + (/INVALID_ARGUMENT/i.test(all) ? " INVALID_ARGUMENT" : ""), detail: sanitize(msg) });
}

function toRaw(p: google.maps.places.Place): RawPlace | null {
  const loc = p.location;
  if (!loc) return null;
  return {
    id: p.id,
    name: p.displayName ?? null,
    lat: loc.lat(),
    lng: loc.lng(),
    primaryType: p.primaryType ?? null,
    types: p.types ?? [],
    rating: numOrNull(p.rating),
    ratingCount: numOrNull(p.userRatingCount),
    priceLevel: priceToNumber(p.priceLevel),
    businessStatus: p.businessStatus ?? null,
    mapsUri: p.googleMapsURI ?? null,
    address: p.shortFormattedAddress ?? null,
  };
}

export function browserNearbyFetcher(center: LatLng, radiusM: number): NearbyFetcher {
  return async (types, rank) => {
    try {
      const { Place } = await placesLib();
      const { places } = await Place.searchNearby({
        fields: FIELDS,
        includedTypes: types,
        maxResultCount: 20,
        rankPreference: rank as google.maps.places.SearchNearbyRankPreferenceString,
        language: "ar",
        region: "sa",
        locationRestriction: { center, radius: radiusM },
      });
      return { ok: true, places: places.map(toRaw).filter((x): x is RawPlace => !!x) };
    } catch (e) {
      return { ok: false, status: classifyBrowserError(e) };
    }
  };
}

export async function browserTextSearch(query: string, bias: LatLng | null) {
  try {
    const { Place } = await placesLib();
    const { places } = await Place.searchByText({
      textQuery: query,
      fields: ["id", "displayName", "location", "shortFormattedAddress"],
      language: "ar",
      region: "sa",
      maxResultCount: 5,
      ...(bias ? { locationBias: { center: bias, radius: 50000 } } : {}),
    });
    return {
      ok: true as const,
      results: places
        .filter((p) => p.location)
        .map((p) => ({ label: p.displayName ?? query, detail: p.shortFormattedAddress ?? "", location: { lat: p.location!.lat(), lng: p.location!.lng() } })),
    };
  } catch (e) {
    return { ok: false as const, status: classifyBrowserError(e) };
  }
}
