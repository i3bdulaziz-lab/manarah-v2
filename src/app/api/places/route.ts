// جلب بيانات Google Places (New) من الخادم — فقط إذا كان GOOGLE_MAPS_API_KEY مضبوطًا.
import { NextResponse } from "next/server";
import { activityById } from "@/lib/activities";
import { STOP_STATES, executePlan } from "@/lib/providers/plan";
import { serverGoogleKey, serverNearbyFetcher } from "@/lib/providers/googleServer";
import { envInt, guard } from "@/lib/ratelimit";
import { status } from "@/lib/status";
import { parseStudyRequest } from "@/lib/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// بعد بلوغ الحد: لا يُرسل الخادم أي طلب Google حتى انتهاء فترة الإيقاف (لكل نسخة خادم)
let blockedUntil = 0;
let blockedStatus: import("@/lib/types").ServiceStatus | null = null;

export async function POST(req: Request) {
  const blocked = guard(req, "places", envInt("RATE_PLACES_PER_MIN", 12), envInt("CAP_PLACES_PER_DAY", 300));
  if (blocked) return blocked;
  if (!serverGoogleKey()) return NextResponse.json({ ok: false, status: status("not_configured", { code: "GOOGLE_MAPS_API_KEY" }) });

  const input = parseStudyRequest(await req.json().catch(() => null));
  if (!input) return NextResponse.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });

  if (blockedStatus && blockedUntil > Date.now()) {
    return NextResponse.json({
      ok: false,
      status: status(blockedStatus.state, { code: `${blockedStatus.code ?? blockedStatus.state} — لم يُرسل أي طلب`, detail: "Google موقوف مؤقتًا على الخادم بعد بلوغ الحد", retryAfterSec: Math.round((blockedUntil - Date.now()) / 1000) }),
    });
  }
  const result = await executePlan(activityById(input.activityId), serverNearbyFetcher(input.center, input.radiusM));
  const stop = result.ok ? result.queries.find((q) => STOP_STATES.has(q.status.state))?.status : STOP_STATES.has(result.status.state) ? result.status : null;
  if (stop) {
    blockedStatus = stop;
    blockedUntil = Date.now() + (stop.state === "quota_exhausted" ? 6 * 3600_000 : stop.state === "rate_limited" ? Math.max(60, stop.retryAfterSec ?? 300) * 1000 : 3600_000);
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
