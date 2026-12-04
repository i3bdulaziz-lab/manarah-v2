// اختبار اتصال مستقل بـ Gemini: قائمة النماذج المتاحة للمفتاح + طلب بث قصير عبر مسار المحلل نفسه.
// لا يعيد المفتاح ولا أي جزء منه. محدود المعدل لأنه يستهلك طلبًا من الحصة المجانية.
import { NextResponse } from "next/server";
import { testGemini } from "@/lib/ai/gemini";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const limited = rateLimit(req, "ai-test", 3);
  if (limited) return limited;
  const result = await testGemini(req.signal);
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
