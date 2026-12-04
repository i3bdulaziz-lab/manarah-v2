// تحويل العناوين وأسماء الأحياء إلى إحداثيات من الخادم:
// 1) Google Places Text Search (إذا توفر مفتاح خادم)  2) Nominatim (OpenStreetMap) كبديل مجاني.
// ملاحظة: البحث من المتصفح عبر مكتبة Places يتم في الواجهة قبل الوصول لهذا المسار.
import { NextResponse } from "next/server";
import { serverGoogleKey, serverTextSearch } from "@/lib/providers/googleServer";
import { envInt, guard } from "@/lib/ratelimit";
import { classifyFetchError, classifyGoogleError, status } from "@/lib/status";
import type { ServiceStatus } from "@/lib/types";
import { cleanText, validLatLng } from "@/lib/validate";

export const dynamic = "force-dynamic";

const NOMINATIM = () => process.env["NOMINATIM_URL"]?.trim() || "https://nominatim.openstreetmap.org/search";

export async function POST(req: Request) {
  const blocked = guard(req, "geocode", envInt("RATE_GEOCODE_PER_MIN", 20), envInt("CAP_GEOCODE_PER_DAY", 800));
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as { query?: unknown; bias?: unknown; provider?: unknown } | null;
  const query = cleanText(body?.query, 160);
  if (query.length < 2) return NextResponse.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });
  const bias = validLatLng(body?.bias) ? body!.bias : null;
  const attempts: { provider: string; status: ServiceStatus }[] = [];

  if (serverGoogleKey() && body?.provider !== "osm") {
    const r = await serverTextSearch(query, bias);
    if (r?.ok) return NextResponse.json({ ok: true, provider: "google-server", results: r.results, attempts });
    if (r && !r.ok) attempts.push({ provider: "google-server", status: r.status });
  }

  if (process.env["OSM_FALLBACK"] !== "off") {
    try {
      const url = new URL(NOMINATIM());
      url.searchParams.set("q", query);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("countrycodes", "sa");
      url.searchParams.set("accept-language", "ar");
      url.searchParams.set("limit", "5");
      if (bias) url.searchParams.set("viewbox", `${bias.lng - 0.5},${bias.lat + 0.5},${bias.lng + 0.5},${bias.lat - 0.5}`);
      const res = await fetch(url, {
        headers: { "User-Agent": "MANARAH/2.0 (spatial market analysis; on-demand search)" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const text = await res.text();
      if (!res.ok) attempts.push({ provider: "osm", status: classifyGoogleError(res.status, text) });
      else {
        const arr = JSON.parse(text) as { lat: string; lon: string; display_name: string; name?: string }[];
        return NextResponse.json({
          ok: true,
          provider: "osm",
          results: arr.map((x) => ({
            label: x.name || x.display_name.split(",")[0],
            detail: x.display_name.split(",").slice(1, 3).join("،").trim(),
            location: { lat: Number(x.lat), lng: Number(x.lon) },
          })),
          attempts,
        });
      }
    } catch (e) {
      attempts.push({ provider: "osm", status: classifyFetchError(e) });
    }
  }
  return NextResponse.json({ ok: false, status: attempts.at(-1)?.status ?? status("not_configured"), attempts });
}
