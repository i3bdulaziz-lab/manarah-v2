"use client";
// المحلل الاستراتيجي — لوحة قابلة للتوسيع، تعتمد فقط على بيانات الجلسة الحالية.
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, RotateCcw, Square, X } from "lucide-react";
import { Component, type ReactNode } from "react";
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
  const [lastQ, setLastQ] = useState("");
  const [model, setModel] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<GeminiTest | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // تنبيه: يجب ألا يعيد useEffect إلا دالة تنظيف. scrollIntoView في المتصفحات الحديثة قد يعيد Promise،
  // وإعادته من التأثير كانت تُسقط الصفحة كلها عند وصول أول رسالة («This page couldn't load»).
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming]);
  useEffect(() => {
    return () => ctrl.current?.abort();
  }, []);

  const send = async (text: string) => {
    const q = text.trim().slice(0, 1000);
    if (!q || streaming) return;
    setError(null);
    setTest(null);
    setInput("");
    setLastQ(q);
    const base: ChatMessage[] = [...messages, { role: "user", content: q }];
    setMessages([...base, { role: "assistant", content: "" }]);
    setStreaming(true);
    setService("gemini", "loading");
    const c = new AbortController();
    ctrl.current = c;
    let acc = "";
    let done = false;
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: base, active: slim(active), comparison: comparison.map(slim) }),
        signal: c.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { status?: ServiceStatus } | null;
        throw Object.assign(new Error("http"), {
          st:
            j?.status ??
            status(res.status === 429 ? "rate_limited" : res.status === 413 ? "unknown" : res.status === 401 ? "unauthorized" : "outage", {
              code: `HTTP ${res.status}`,
              detail: res.status === 413 ? "حجم بيانات التحليل أكبر من الحد المسموح للطلب." : res.status === 401 ? "انتهت جلسة الدخول — أعد تحميل الصفحة وأدخل رمز الوصول." : undefined,
            }),
        });
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      const handle = (raw: string) => {
        const ln = raw.trim();
        if (!ln) return;
        let ev: { t: string; text?: string; status?: ServiceStatus; model?: string };
        try {
          ev = JSON.parse(ln);
        } catch {
          return; // سطر تالف لا يُسقط المحادثة
        }
        if (ev.t === "meta" && ev.model) setModel(ev.model);
        else if (ev.t === "delta" && ev.text) {
          acc += ev.text;
          setMessages([...base, { role: "assistant", content: acc }]);
        } else if (ev.t === "done") done = true;
        else if (ev.t === "error") throw Object.assign(new Error("ai"), { st: ev.status ?? status("unknown") });
      };
      for (;;) {
        const { value, done: eof } = await reader.read();
        if (eof) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const ln = buf.slice(0, i);
          buf = buf.slice(i + 1);
          handle(ln);
        }
      }
      handle(buf);
      if (!done)
        throw Object.assign(new Error("cut"), {
          st: status("timeout", { code: "STREAM_INTERRUPTED", detail: acc ? "انقطع البث قبل اكتمال الرد؛ عُرض الجزء الذي وصل." : "انقطع الاتصال قبل وصول أي رد (قد تكون مهلة الخادم انتهت)." }),
        });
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

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const res = await fetch("/api/ai/test", { cache: "no-store" });
      const j = (await res.json().catch(() => null)) as GeminiTest | { status?: ServiceStatus } | null;
      if (j && "configured" in j) {
        setTest(j);
        setService("gemini", j.ok ? status("ok", { code: j.model }) : j.status);
      } else setTest({ ok: false, status: (j as { status?: ServiceStatus } | null)?.status ?? status("outage", { code: `HTTP ${res.status}` }) });
    } catch (e) {
      setTest({ ok: false, status: classifyFetchError(e) });
    } finally {
      setTesting(false);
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
              setTest(null);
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
                {m.content ? (
                  <SafeMessage raw={m.content}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </SafeMessage>
                ) : (
                  <span className="text-mute">جارٍ التحليل…</span>
                )}
              </div>
            )
          )
        )}
        {error && (
          <div role="alert" className="border-s-2 border-red bg-red/10 px-3 py-2 text-[12.5px] leading-relaxed">
            <div className="font-bold">تعذّر الحصول على رد: {STATE_TEXT[error.state]}</div>
            {error.code && <code className="mt-1 block break-words text-[11px] text-dim">{error.code}</code>}
            {error.detail && <div className="mt-1 break-words text-[11.5px] text-mute">{error.detail}</div>}
            {error.retryAfterSec ? <div className="mt-1 text-mute">أعد المحاولة بعد {error.retryAfterSec} ثانية تقريبًا.</div> : null}
            <div className="mt-2 flex gap-4 text-[12px]">
              {lastQ && (
                <button onClick={() => send(lastQ)} disabled={streaming} className="text-blue hover:underline disabled:opacity-40">
                  إعادة إرسال السؤال
                </button>
              )}
              <button onClick={runTest} disabled={testing} className="text-blue hover:underline disabled:opacity-40">
                {testing ? "جارٍ اختبار الاتصال…" : "اختبار الاتصال بـ Gemini"}
              </button>
            </div>
          </div>
        )}
        {test && <TestResult t={test} />}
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
        <div className="mt-1.5 flex items-start justify-between gap-3 text-[10.5px] text-dim">
          <p>إجابات آلية من بيانات الجلسة؛ تحقّق منها قبل القرار. لا تُرسَل بيانات شخصية.{model ? <span className="num"> · {model}</span> : null}</p>
          <button type="button" onClick={runTest} disabled={testing || streaming} className="shrink-0 hover:text-blue disabled:opacity-40">
            {testing ? "جارٍ الاختبار…" : "اختبار الاتصال"}
          </button>
        </div>
      </form>
    </aside>
  );
}

/* ------------------------------ اختبار الاتصال ------------------------------ */
interface GeminiTest {
  ok: boolean;
  status: ServiceStatus;
  configured?: boolean;
  primary?: string;
  primaryListed?: boolean | null;
  modelsStatus?: ServiceStatus;
  freeTierModels?: string[];
  chain?: string[];
  model?: string;
  reply?: string;
  streamChunks?: number;
  firstByteMs?: number;
  totalMs?: number;
}

function TestResult({ t }: { t: GeminiTest }) {
  const row = (k: string, v: ReactNode) => (
    <div className="flex gap-2">
      <span className="w-28 shrink-0 text-dim">{k}</span>
      <span className="min-w-0 break-words">{v}</span>
    </div>
  );
  return (
    <div className={`space-y-1 border-s-2 ${t.ok ? "border-blue" : "border-red"} bg-s1 px-3 py-2 text-[11.5px]`}>
      <div className="text-[12.5px] font-bold">{t.ok ? "الاتصال بـ Gemini يعمل" : `فشل اختبار Gemini: ${STATE_TEXT[t.status.state]}`}</div>
      {t.configured === false && row("المفتاح", "GEMINI_API_KEY غير موجود في إعدادات الخادم")}
      {t.primary && row("النموذج الأساسي", <span className="num">{t.primary}{t.primaryListed === false ? " — غير متاح لهذا المفتاح" : ""}</span>)}
      {t.modelsStatus && t.modelsStatus.state !== "ok" && row("قائمة النماذج", `${STATE_TEXT[t.modelsStatus.state]} ${t.modelsStatus.code ?? ""}`)}
      {t.freeTierModels && row("نماذج Flash المتاحة", t.freeTierModels.length ? <span className="num">{t.freeTierModels.join("، ")}</span> : "لا يوجد")}
      {t.chain && row("ترتيب الاستخدام", <span className="num">{t.chain.join(" ← ")}</span>)}
      {t.ok && row("النموذج المستجيب", <span className="num">{t.model}</span>)}
      {t.ok && row("البث", <span className="num">{t.streamChunks} جزء · أول رد {t.firstByteMs}ms · الإجمالي {t.totalMs}ms</span>)}
      {t.ok && t.reply && row("الرد", t.reply)}
      {!t.ok && t.status.code && row("الرمز", <code className="text-[11px]">{t.status.code}</code>)}
      {!t.ok && t.status.detail && row("التفاصيل", t.status.detail)}
      {!t.ok && t.status.retryAfterSec ? row("إعادة المحاولة", `بعد ${t.status.retryAfterSec} ثانية`) : null}
    </div>
  );
}

/** نرسل كل السجلات لكن بلا الحقول غير المستخدمة في سياق المحلل (الأنواع، الروابط، العناوين)
 *  للبقاء تحت حد حجم الطلب دون تغيير أي عدد أو مؤشر. */
function slim<T extends Analysis | null>(a: T): T {
  if (!a) return a;
  return { ...a, dataset: { ...a.dataset, records: a.dataset.records.map((r) => ({ ...r, types: [], mapsUri: null, address: null })) } };
}

/** حاجز أخطاء لعرض رسالة واحدة (Markdown) — رسالة تالفة لا تُسقط المحادثة */
class SafeMessage extends Component<{ children: ReactNode; raw: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <div className="whitespace-pre-wrap">{this.props.raw}</div> : this.props.children;
  }
}
