"use client";
// المحلل الاستراتيجي — لوحة قابلة للتوسيع، تعتمد فقط على بيانات الجلسة الحالية.
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, RotateCcw, Square, X } from "lucide-react";
import { setService } from "@/lib/connection";
import { STATE_TEXT, classifyFetchError, status } from "@/lib/status";
import type { Analysis, ChatMessage, ServiceStatus } from "@/lib/types";

const SUGGESTED = [
  "ما أبرز الملاحظات على المشهد التنافسي؟",
  "ما الفجوات المحتملة التي تظهر في بيانات المنافسين؟",
  "ما المعلومات التي يجب التحقق منها ميدانيًا قبل القرار؟",
  "ما حدود هذا التحليل؟",
  "قارن بين المواقع المضافة للمقارنة.",
];

export default function AnalystDrawer({
  active,
  comparison,
  messages,
  setMessages,
  onClose,
}: {
  active: Analysis | null;
  comparison: Analysis[];
  messages: ChatMessage[];
  setMessages: (m: ChatMessage[]) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<ServiceStatus | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [messages, streaming]);
  useEffect(() => () => ctrl.current?.abort(), []);

  const send = async (text: string) => {
    const q = text.trim().slice(0, 1000);
    if (!q || streaming) return;
    setError(null);
    setInput("");
    const base: ChatMessage[] = [...messages, { role: "user", content: q }];
    setMessages([...base, { role: "assistant", content: "" }]);
    setStreaming(true);
    setService("gemini", "loading");
    const c = new AbortController();
    ctrl.current = c;
    let acc = "";
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: base, active, comparison }),
        signal: c.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { status?: ServiceStatus } | null;
        throw Object.assign(new Error("http"), { st: j?.status ?? status(res.status === 429 ? "rate_limited" : "outage", { code: `HTTP ${res.status}` }) });
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const ln = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!ln) continue;
          const ev = JSON.parse(ln) as { t: string; text?: string; status?: ServiceStatus };
          if (ev.t === "delta" && ev.text) {
            acc += ev.text;
            setMessages([...base, { role: "assistant", content: acc }]);
          } else if (ev.t === "error") {
            throw Object.assign(new Error("ai"), { st: ev.status ?? status("unknown") });
          }
        }
      }
      setService("gemini", "ok");
    } catch (e) {
      const aborted = c.signal.aborted;
      const st: ServiceStatus = aborted ? status("idle", { code: "CANCELLED" }) : ((e as { st?: ServiceStatus }).st ?? classifyFetchError(e));
      if (!aborted) {
        setError(st);
        setService("gemini", st);
      }
      // لا نترك ردًا فارغًا في السجل
      setMessages(acc ? [...base, { role: "assistant", content: acc + (aborted ? "\n\n_(أُوقف الرد)_" : "") }] : base);
    } finally {
      setStreaming(false);
      ctrl.current = null;
    }
  };

  return (
    <aside className="no-print flex h-full w-full flex-col border-s border-line bg-track" aria-label="المحلل الاستراتيجي">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <div className="tag">STRATEGIC ANALYST</div>
          <div className="text-[15px] font-bold">المحلل الاستراتيجي</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              ctrl.current?.abort();
              setMessages([]);
              setError(null);
            }}
            disabled={!messages.length}
            className="flex items-center gap-1 px-2 py-1 text-[12px] text-mute hover:text-ink disabled:opacity-40"
          >
            <RotateCcw size={13} /> محادثة جديدة
          </button>
          <button onClick={onClose} aria-label="إغلاق" className="p-1.5 text-mute hover:text-ink">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {!active ? (
          <p className="text-[13px] leading-relaxed text-mute">حلّل موقعًا أولًا. يجيب المحلل اعتمادًا على بيانات التحليل الحالي فقط، ولا يملك بيانات عن السكان أو الإيجارات أو المبيعات.</p>
        ) : messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-[12.5px] leading-relaxed text-mute">
              يناقش المحلل نتائج «{active.study.label}»{comparison.length > 1 ? ` و${comparison.length - 1} مواقع أخرى في المقارنة` : ""}، ويشير إلى المؤشر الذي يستند إليه.
            </p>
            <div className="space-y-1.5">
              {SUGGESTED.filter((s) => comparison.length > 1 || !s.startsWith("قارن")).map((s) => (
                <button key={s} onClick={() => send(s)} className="block w-full border border-line px-3 py-2 text-start text-[12.5px] hover:border-blue">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="ms-8 border-e-2 border-blue bg-s1 px-3 py-2 text-[13px]">
                {m.content}
              </div>
            ) : (
              <div key={i} className="md text-[13.5px] leading-[1.9]">
                {m.content ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown> : <span className="text-mute">جارٍ التحليل…</span>}
              </div>
            )
          )
        )}
        {error && (
          <div className="border-s-2 border-red bg-red/10 px-3 py-2 text-[12.5px]">
            المحلل غير متاح حاليًا: {STATE_TEXT[error.state]}
            {error.retryAfterSec ? ` — أعد المحاولة بعد ${error.retryAfterSec} ثانية تقريبًا.` : ""}
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-line p-3"
      >
        <div className="flex items-end gap-2 border border-line focus-within:border-blue">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={2}
            maxLength={1000}
            disabled={!active}
            placeholder={active ? "اسأل عن نتائج التحليل…" : "لا يوجد تحليل بعد"}
            className="flex-1 resize-none bg-transparent px-3 py-2 text-[13px] outline-none placeholder:text-dim"
          />
          {streaming ? (
            <button type="button" onClick={() => ctrl.current?.abort()} aria-label="إيقاف" className="m-1.5 bg-s2 p-2 text-ink">
              <Square size={14} />
            </button>
          ) : (
            <button type="submit" disabled={!active || !input.trim()} aria-label="إرسال" className="m-1.5 bg-blue p-2 text-black disabled:opacity-30">
              <ArrowUp size={14} />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[10.5px] text-dim">إجابات آلية من بيانات الجلسة؛ تحقّق منها قبل القرار. لا تُرسَل بيانات شخصية.</p>
      </form>
    </aside>
  );
}
