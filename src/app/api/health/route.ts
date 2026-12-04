// التشخيص: بدون probe ⇒ يكشف وجود الإعدادات فقط (بلا قيم).
// مع ?probe=1 ⇒ يتحقق فعليًا من الخدمات عند الطلب فقط (لا استطلاع دوري يستهلك الحصص).
import { NextResponse } from "next/server";
import { aiHealth, listModels } from "@/lib/ai/gemini";
import { listFreeModels, orHealth, orKeyInfo } from "@/lib/ai/openrouter";
import { routerHealth } from "@/lib/ai/router";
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
      OPENROUTER_API_KEY: { present: describeEnv(process.env["OPENROUTER_API_KEY"]).present },
      MANARAH_ACCESS_CODE: { present: !!process.env["MANARAH_ACCESS_CODE"]?.trim() },
      OSM_FALLBACK: process.env["OSM_FALLBACK"] === "off" ? "off" : "on",
      OVERPASS_SERVERS: overpassServers().map(hostOf),
    },
    ai: aiHealth(),
    openrouter: orHealth(),
    router: routerHealth(),
  };
  if (!probe) return NextResponse.json({ ok: true, config }, { headers: { "Cache-Control": "no-store" } });

  const limited = rateLimit(req, "health-probe", 4);
  if (limited) return limited;
  const [gemini, openrouter, places, osm] = await Promise.all([
    listModels(true).then((r) => ({
      status: r.status,
      primaryListed: r.models.includes(config.ai.primary),
      flashModels: r.models.filter((m) => /flash/.test(m)).slice(0, 12),
    })),
    // OpenRouter: قائمة النماذج المجانية + صلاحية المفتاح (بلا توليد ⇒ لا يستهلك الحصة)
    Promise.all([listFreeModels(true), orKeyInfo()]).then(([m, k]) => ({
      status: !config.openrouter.configured
        ? status("not_configured", { code: "OPENROUTER_API_KEY" })
        : k.status.state !== "ok"
          ? k.status
          : m.status.state !== "ok"
            ? m.status
            : status(m.free.length ? "ok" : "empty", { code: m.free.length ? `${m.free.length} نموذجًا مجانيًا متاحًا` : "NO_FREE_MODELS", detail: m.free.slice(0, 5).join("، ") || undefined }),
      freeModels: m.free.length,
      sample: m.free.slice(0, 8),
    })),
    serverGoogleKey()
      ? serverTextSearch("الرياض", null).then((r) => (r?.ok ? status("ok") : r ? r.status : status("unknown")))
      : Promise.resolve(status("not_configured", { code: "GOOGLE_MAPS_API_KEY" })),
    process.env["OSM_FALLBACK"] === "off" ? Promise.resolve(status("not_configured", { code: "OSM_FALLBACK=off" })) : probeOverpass(),
  ]);
  return NextResponse.json({ ok: true, config, probes: { gemini, openrouter, placesServer: places, osm, checkedAt: new Date().toISOString() } }, { headers: { "Cache-Control": "no-store" } });
}
