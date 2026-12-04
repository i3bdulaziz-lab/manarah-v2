"use client";
// المحلل الاستراتيجي — لوحة قابلة للتوسيع، تعتمد فقط على بيانات الجلسة الحالية.
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, RotateCcw, Square, X } from "lucide-react";
import { Component, type ReactNode } from "react";
import { setService } from "@/lib/connection";
import { aiBlock, clearAiBlock, noteAiFailure, reportAiFailures, reportAiSuccess, type AiProvider, type ProviderFailure } from "@/lib/aiStatus";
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
  const [testing, setTesting] = useState<AiProvider | null>(null);
  const [tests, setTests] = useState<Partial<Record<AiProvider, ProviderTest>>>({});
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
    // كل المزودين موقوفون (حصة/معدل) ⇒ لا نرسل طلبًا سيُرفض؛ نعرض موعد الاستئناف
    const blocked = aiBlock();
    if (blocked) {
      setError(status(blocked.status.state, { code: `${blocked.status.code ?? blocked.status.state} — لم يُرسل الطلب`, detail: `${blocked.status.detail ?? ""} يُستأنف الإرسال تلقائيًا الساعة ${hhmm(blocked.until)}.`.trim(), retryAfterSec: Math.ceil((blocked.until - Date.now()) / 1000) }));
      return;
    }
    setError(null);
    setTests({});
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
    let used = null as { provider: AiProvider; model: string; fallbackFrom: ProviderFailure[] } | null;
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
        let ev: { t: string; text?: string; status?: ServiceStatus; model?: string; provider?: AiProvider; fallbackFrom?: ProviderFailure[]; failures?: ProviderFailure[] };
        try {
          ev = JSON.parse(ln);
        } catch {
          return; // سطر تالف لا يُسقط المحادثة
        }
        if (ev.t === "meta" && ev.model) {
          used = { provider: ev.provider ?? "gemini", model: ev.model, fallbackFrom: ev.fallbackFrom ?? [] };
          setModel(ev.model);
        } else if (ev.t === "delta" && ev.text) {
          acc += ev.text;
          setMessages([...base, { role: "assistant", content: acc, model: used?.model, provider: used?.provider }]);
        } else if (ev.t === "done") {
          done = true;
          if (used && ev.model) used.model = ev.model; // النموذج الفعلي الذي خدم الطلب
        } else if (ev.t === "error") throw Object.assign(new Error("ai"), { st: ev.status ?? status("unknown"), failures: ev.failures });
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
      if (used) {
        reportAiSuccess(used.provider, used.model, used.fallbackFrom);
        setModel(used.model);
        setMessages([...base, { role: "assistant", content: acc, model: used.model, provider: used.provider }]);
      }
    } catch (e) {
      const aborted = c.signal.aborted;
      const st: ServiceStatus = aborted ? status("idle", { code: "CANCELLED" }) : ((e as { st?: ServiceStatus }).st ?? classifyFetchError(e));
      if (!aborted) {
        const failures = (e as { failures?: ProviderFailure[] }).failures;
        setError(st);
        reportAiFailures(failures, st);
        noteAiFailure(st, failures);
      }
      // لا نترك ردًا فارغًا في السجل
      setMessages(acc ? [...base, { role: "assistant", content: acc + (aborted ? "\n\n_(أُوقف الرد)_" : ""), model: used?.model, provider: used?.provider }] : base);
    } finally {
      setStreaming(false);
      ctrl.current = null;
    }
  };

  const runTest = async (provider: AiProvider) => {
    setTesting(provider);
    setTests((t) => ({ ...t, [provider]: undefined }));
    let r: ProviderTest;
    try {
      const res = await fetch(`/api/ai/test?provider=${provider}`, { cache: "no-store" });
      const j = (await res.json().catch(() => null)) as ProviderTest | { status?: ServiceStatus } | null;
      r = j && "configured" in j ? j : { provider, ok: false, status: (j as { status?: ServiceStatus } | null)?.status ?? status("outage", { code: `HTTP ${res.status}` }) };
    } catch (e) {
      r = { provider, ok: false, status: classifyFetchError(e) };
    }
    setTests((t) => ({ ...t, [provider]: r }));
    if (r.ok) {
      setService(provider, status("ok", { code: r.model }));
      clearAiBlock(); // مزود واحد على الأقل يعمل ⇒ يُسمح بالإرسال
    } else setService(provider, r.status);
    setTesting(null);
  };

  const testButtons = (cls: string) =>
    (["gemini", "openrouter"] as const).map((p) => (
      <button key={p} type="button" onClick={() => runTest(p)} disabled={!!testing || streaming} className={cls}>
        {testing === p ? "جارٍ الاختبار…" : `اختبار ${p === "gemini" ? "Gemini" : "OpenRouter"}`}
      </button>
    ));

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
              setTests({});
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
                {m.content && m.model && (
                  <div className="num mt-1 text-[10.5px] text-dim">
                    {m.model}
                    {m.provider === "openrouter" ? " · عبر OpenRouter (احتياطي مجاني)" : ""}
                  </div>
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
              {testButtons("text-blue hover:underline disabled:opacity-40")}
            </div>
          </div>
        )}
        {(["gemini", "openrouter"] as const).map((p) => {
          const t = tests[p];
          return t ? <TestResult key={p} t={t} /> : null;
        })}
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
          <span className="flex shrink-0 gap-2">{testButtons("hover:text-blue disabled:opacity-40")}</span>
        </div>
      </form>
    </aside>
  );
}

/* ------------------------------ اختبار الاتصال ------------------------------ */
interface ProviderTest {
  provider: AiProvider;
  ok: boolean;
  status: ServiceStatus;
  configured?: boolean;
  primary?: string;
  primaryListed?: boolean | null;
  modelsStatus?: ServiceStatus;
  keyStatus?: ServiceStatus;
  freeTier?: boolean | null;
  freeTierModels?: string[];
  chineseModels?: string[];
  totalFree?: number;
  chain?: string[];
  model?: string;
  reply?: string;
  streamChunks?: number;
  firstByteMs?: number;
  totalMs?: number;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "2-digit", minute: "2-digit" });

function TestResult({ t }: { t: ProviderTest }) {
  const name = t.provider === "openrouter" ? "OpenRouter" : "Gemini";
  const row = (k: string, v: ReactNode) => (
    <div className="flex gap-2">
      <span className="w-28 shrink-0 text-dim">{k}</span>
      <span className="min-w-0 break-words">{v}</span>
    </div>
  );
  return (
    <div className={`space-y-1 border-s-2 ${t.ok ? "border-blue" : "border-red"} bg-s1 px-3 py-2 text-[11.5px]`}>
      <div className="text-[12.5px] font-bold">{t.ok ? `الاتصال بـ ${name} يعمل` : `فشل اختبار ${name}: ${STATE_TEXT[t.status.state]}`}</div>
      {t.configured === false && row("المفتاح", `${t.provider === "openrouter" ? "OPENROUTER_API_KEY" : "GEMINI_API_KEY"} غير موجود في إعدادات الخادم`)}
      {t.keyStatus && t.keyStatus.state !== "ok" && row("المفتاح", `${STATE_TEXT[t.keyStatus.state]} ${t.keyStatus.code ?? ""}`)}
      {t.freeTier != null && row("نوع الحساب", t.freeTier ? "مجاني (لم يُشحن رصيد)" : "به رصيد مشحون — تبقى منارة على النماذج المجانية فقط")}
      {t.primary && row("النموذج الأساسي", <span className="num">{t.primary}{t.primaryListed === false ? " — غير متاح لهذا المفتاح" : ""}</span>)}
      {t.modelsStatus && t.modelsStatus.state !== "ok" && row("قائمة النماذج", `${STATE_TEXT[t.modelsStatus.state]} ${t.modelsStatus.code ?? ""}`)}
      {t.freeTierModels &&
        row(
          t.provider === "openrouter" ? `النماذج المجانية${t.totalFree != null ? ` (${t.totalFree})` : ""}` : "نماذج Flash المتاحة",
          t.freeTierModels.length ? <span className="num">{t.freeTierModels.join("، ")}</span> : "لا يوجد"
        )}
      {t.chineseModels && row("صينية مجانية", t.chineseModels.length ? <span className="num">{t.chineseModels.join("، ")}</span> : "غير متوفرة حاليًا")}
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
