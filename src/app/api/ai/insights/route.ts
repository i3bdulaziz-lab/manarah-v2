// الرؤى الاستراتيجية المنظمة — مخرجات JSON مُتحقق منها، كل عنصر مرتبط بمؤشر محسوب.
import { NextResponse } from "next/server";
import { ANALYST_SYSTEM, dataBlock } from "@/lib/ai/context";
import { AiError, dedupe } from "@/lib/ai/gemini";
import { AllProvidersFailed, generateJsonAny } from "@/lib/ai/router";
import { isAnalysis, readJson } from "@/lib/ai/request";
import { INSIGHTS_SCHEMA, validateInsights } from "@/lib/ai/validate";
import { envInt, guard } from "@/lib/ratelimit";
import { status } from "@/lib/status";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PROMPT = `أعد رؤى استراتيجية للموقع النشط بصيغة JSON حسب المخطط.
- executiveSummary: فقرة من 3–4 جمل تلخص المشهد التنافسي وحدود البيانات.
- observations / opportunities / risks / recommendations: لكل عنصر نص موجز و evidence = قائمة مفاتيح مؤشرات من metrics (مثل "weighted_rating") يستند إليها. لا تذكر عنصرًا بلا دليل.
- opportunities: فرص تميز محتملة مدعومة بالبيانات فقط، بصياغة احتمالية.
- risks: مخاطر ونقاط تحتاج تحققًا، وتشمل حدود البيانات.
- hypotheses: فرضيات غير مؤكدة مع طريقة التحقق الميداني منها.
- recommendations: خطوات بحث وتحقق عملية قبل القرار، لا توصيات استثمارية قاطعة.
لا تذكر السكان أو الدخل أو الإيجارات أو الطلب الفعلي إلا كمعلومات غير متوفرة.`;

export async function POST(req: Request) {
  const blocked = guard(req, "ai-insights", envInt("RATE_AI_INSIGHTS_PER_MIN", 4), envInt("CAP_AI_PER_DAY", 400));
  if (blocked) return blocked;
  const body = (await readJson(req)) as { active?: unknown } | null;
  if (!body || !isAnalysis(body.active)) return NextResponse.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });
  const a = body.active;
  const keys = a.stats.metrics.map((m) => m.key);

  try {
    const result = await dedupe(`insights:${a.id}:${a.createdAt}`, () =>
      generateJsonAny(
        {
          system: ANALYST_SYSTEM,
          contents: [{ role: "user", parts: [{ text: `${dataBlock(a, [])}\n\n${PROMPT}` }] }],
          generationConfig: { responseSchema: INSIGHTS_SCHEMA, temperature: 0.25 },
        },
        req.signal,
        JSON.stringify(INSIGHTS_SCHEMA)
      )
    );
    const insights = validateInsights(result.data, keys);
    if (!insights) return NextResponse.json({ ok: false, status: status("unknown", { code: "INVALID_STRUCTURE" }) });
    return NextResponse.json({ ok: true, model: result.model, provider: result.provider, insights, generatedAt: new Date().toISOString() });
  } catch (e) {
    const st = e instanceof AllProvidersFailed || e instanceof AiError ? e.status : status("unknown");
    return NextResponse.json({ ok: false, status: st, failures: e instanceof AllProvidersFailed ? e.failures : undefined });
  }
}
