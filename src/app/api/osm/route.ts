// مصدر بديل: OpenStreetMap عبر Overpass API (مجاني، بدون مفتاح، ترخيص ODbL).
import { NextResponse } from "next/server";
import { activityById } from "@/lib/activities";
import { OSM_LIMITS, fetchOsm } from "@/lib/providers/osm";
import { fromOsm } from "@/lib/providers/normalize";
import { envInt, guard } from "@/lib/ratelimit";
import { status } from "@/lib/status";
import type { QueryLog } from "@/lib/types";
import { parseStudyRequest } from "@/lib/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // حد Vercel Hobby؛ التبديل بين الخوادم ضمن ميزانية 45ث

export async function POST(req: Request) {
  if (process.env["OSM_FALLBACK"] === "off") return NextResponse.json({ ok: false, status: status("not_configured", { code: "OSM_FALLBACK=off" }) });
  // سياسة Overpass: استخدام معتدل — حدود محافظة
  const blocked = guard(req, "osm", envInt("RATE_OSM_PER_MIN", 6), envInt("CAP_OSM_PER_DAY", 500));
  if (blocked) return blocked;
  const input = parseStudyRequest(await req.json().catch(() => null));
  if (!input) return NextResponse.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });

  const activity = activityById(input.activityId);
  const res = await fetchOsm(activity, input.center, input.radiusM);
  if (!res.ok) return NextResponse.json({ ok: false, status: res.status, attempts: res.attempts });

  const records = fromOsm(res.elements, activity, input.center, input.radiusM);
  const count = (role: string) => records.filter((r) => r.role === role || (role === "competitor" && r.role === "direct")).length;
  const mk = (purpose: QueryLog["purpose"], n: number, limit: number): QueryLog => ({
    purpose,
    status: status(n ? "ok" : "empty"),
    returned: n,
    capped: n >= limit,
    limit,
  });
  const queries: QueryLog[] = [
    mk("competitors_popular", count("competitor"), OSM_LIMITS.competitors),
    mk("facilities_a", count("facility"), OSM_LIMITS.facilities),
    mk("transit", count("transit"), OSM_LIMITS.transit),
  ];
  return NextResponse.json(
    { ok: true, records, queries, server: res.cached ? `${res.server} (نسخة محفوظة مؤقتًا)` : res.server, attempts: res.attempts },
    { headers: { "Cache-Control": "no-store" } }
  );
}
