// المحلل الاستراتيجي: بث NDJSON — {t:"meta", provider, model, fallbackFrom} ثم {t:"delta"} ثم {t:"done"} أو {t:"error"}.
// Gemini أساسي، وOpenRouter (نماذج مجانية فقط) احتياطي تلقائي بنفس السياق والمحادثة.
import { ANALYST_SYSTEM, dataBlock } from "@/lib/ai/context";
import { AiError } from "@/lib/ai/gemini";
import { AllProvidersFailed, streamChat } from "@/lib/ai/router";
import { isAnalysis, readJson } from "@/lib/ai/request";
import { envInt, guard } from "@/lib/ratelimit";
import { status } from "@/lib/status";
import type { ChatMessage } from "@/lib/types";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = guard(req, "ai-chat", envInt("RATE_AI_CHAT_PER_MIN", 8), envInt("CAP_AI_PER_DAY", 400));
  if (blocked) return blocked;
  const body = (await readJson(req)) as { messages?: unknown; active?: unknown; comparison?: unknown } | null;
  if (!body || !Array.isArray(body.messages)) return Response.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST", detail: "جسم الطلب غير صالح أو أكبر من الحد المسموح." }) }, { status: 400 });

  const messages = (body.messages as ChatMessage[])
    .filter((m) => m && (m.role === "user" || m.role === "assistant"))
    .slice(-10)
    .map((m) => ({ role: m.role, content: cleanText(m.content, m.role === "user" ? 1000 : 4000) }))
    .filter((m) => m.content);
  if (!messages.length || messages.at(-1)!.role !== "user") return Response.json({ ok: false, status: status("unknown", { code: "BAD_REQUEST" }) }, { status: 400 });
  const active = isAnalysis(body.active) ? body.active : null;
  const others = Array.isArray(body.comparison) ? body.comparison.filter(isAnalysis).filter((a) => a.id !== active?.id).slice(0, 4) : [];

  const contents = [
    { role: "user" as const, parts: [{ text: `بيانات الجلسة التحليلية:\n${dataBlock(active, others)}` }] },
    { role: "model" as const, parts: [{ text: "استلمت البيانات وسأعتمد عليها وحدها." }] },
    ...messages.map((m) => ({ role: m.role === "assistant" ? ("model" as const) : ("user" as const), parts: [{ text: m.content }] })),
  ];

  const enc = new TextEncoder();
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + "\n");
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const s = await streamChat({ system: ANALYST_SYSTEM, contents }, req.signal);
        controller.enqueue(line({ t: "meta", provider: s.provider, model: s.model, fallbackFrom: s.failures }));
        for await (const c of s.chunks) controller.enqueue(line({ t: "delta", text: c }));
        const served = s.info().servedModel;
        controller.enqueue(line({ t: "done", provider: s.provider, model: served || s.model }));
      } catch (e) {
        const st = e instanceof AllProvidersFailed || e instanceof AiError ? e.status : status("unknown", { code: (e as Error)?.name || "SERVER_ERROR" });
        try {
          controller.enqueue(line({ t: "error", status: st, failures: e instanceof AllProvidersFailed ? e.failures : undefined }));
        } catch {}
      }
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
