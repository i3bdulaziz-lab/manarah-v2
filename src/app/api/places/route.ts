// جلب بيانات Google Places (New) من الخادم — فقط إذا كان GOOGLE_MAPS_API_KEY مضبوطًا.
import { NextResponse } from "next/server";
import { activityById } from "@/lib/activities";
import { executePlan } from "@/lib/providers/plan";
import { serverGoogleKey, serverNearbyFetcher } from "@/lib/providers/googleServer";
import { envInt, guard } from "@/lib/ratelimit";
import { status } from "@/lib/status";
import { parseStudyRequest } from "@/lib/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const blocked = guard(req, "places", envInt("RATE_PLACES_PER_MIN", 12), envInt("CAP_PLACES_PER_DAY", 300));
  if (blocked) return blocked;
  if (!serverGoogleKey()) return NextResponse.json({ ok: false, status: status("not_configured", { code: "GOOGLE_MAPS_API_KEY" }) });

  const input = parseStudyRequest(await req.json().catch(() => null));
  if (!input) return NextResponse.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });

  const result = await executePlan(activityById(input.activityId), serverNearbyFetcher(input.center, input.radiusM));
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
