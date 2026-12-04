// التشخيص: بدون probe ⇒ يكشف وجود الإعدادات فقط (بلا قيم).
// مع ?probe=1 ⇒ يتحقق فعليًا من الخدمات عند الطلب فقط (لا استطلاع دوري يستهلك الحصص).
import { NextResponse } from "next/server";
import { aiHealth, listModels } from "@/lib/ai/gemini";
import { describeEnv } from "@/lib/env";
import { serverGoogleKey, serverTextSearch } from "@/lib/providers/googleServer";
import { hostOf, overpassServers, probeOverpass } from "@/lib/providers/osm";
import { rateLimit } from "@/lib/ratelimit";
import { status } from "@/lib/status";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  const config = {
    vercelEnv: process.env.VERCEL_ENV ?? "local",
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    env: {
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: describeEnv(process.env["NEXT_PUBLIC_GOOGLE_MAPS_API_KEY"]),
      NEXT_PUBLIC_GOOGLE_MAP_ID: process.env["NEXT_PUBLIC_GOOGLE_MAP_ID"] ? "set" : "(DEMO_MAP_ID)",
      GOOGLE_MAPS_API_KEY: describeEnv(process.env["GOOGLE_MAPS_API_KEY"]),
      GEMINI_API_KEY: { present: describeEnv(process.env["GEMINI_API_KEY"]).present },
      MANARAH_ACCESS_CODE: { present: !!process.env["MANARAH_ACCESS_CODE"]?.trim() },
      OSM_FALLBACK: process.env["OSM_FALLBACK"] === "off" ? "off" : "on",
      OVERPASS_SERVERS: overpassServers().map(hostOf),
    },
    ai: aiHealth(),
  };
  if (!probe) return NextResponse.json({ ok: true, config }, { headers: { "Cache-Control": "no-store" } });

  const limited = rateLimit(req, "health-probe", 4);
  if (limited) return limited;
  const [gemini, places, osm] = await Promise.all([
    listModels(true).then((r) => ({
      status: r.status,
      primaryListed: r.models.includes(config.ai.primary),
      flashModels: r.models.filter((m) => /flash/.test(m)).slice(0, 12),
    })),
    serverGoogleKey()
      ? serverTextSearch("الرياض", null).then((r) => (r?.ok ? status("ok") : r ? r.status : status("unknown")))
      : Promise.resolve(status("not_configured", { code: "GOOGLE_MAPS_API_KEY" })),
    process.env["OSM_FALLBACK"] === "off" ? Promise.resolve(status("not_configured", { code: "OSM_FALLBACK=off" })) : probeOverpass(),
  ]);
  return NextResponse.json({ ok: true, config, probes: { gemini, placesServer: places, osm, checkedAt: new Date().toISOString() } }, { headers: { "Cache-Control": "no-store" } });
}
