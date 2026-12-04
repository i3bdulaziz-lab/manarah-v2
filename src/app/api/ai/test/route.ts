// اختبار اتصال مستقل لكل مزود: /api/ai/test?provider=gemini أو ?provider=openrouter
// Gemini: قائمة النماذج + طلب بث قصير. OpenRouter: صلاحية المفتاح + النماذج المجانية + طلب بث قصير بنموذج مجاني.
// لا يعيد أي مفتاح. محدود المعدل لأنه يستهلك طلبًا واحدًا من الحصة.
import { NextResponse } from "next/server";
import { testGemini } from "@/lib/ai/gemini";
import { testOpenRouter } from "@/lib/ai/openrouter";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const provider = new URL(req.url).searchParams.get("provider") === "openrouter" ? "openrouter" : "gemini";
  const limited = rateLimit(req, `ai-test:${provider}`, 3);
  if (limited) return limited;
  const result = provider === "openrouter" ? await testOpenRouter(req.signal) : await testGemini(req.signal);
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
