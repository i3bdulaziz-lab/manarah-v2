"use client";

import { RefreshCw } from "lucide-react";
import { activityById } from "@/lib/activities";
import { UNAVAILABLE_DATA } from "@/lib/ai/context";
import { VERIFICATION_STEPS, ruleObservations } from "@/lib/observations";
import { SOURCE_LABEL } from "@/lib/stats";
import { STATE_TEXT } from "@/lib/status";
import type { Analysis, EvidenceItem, ServiceStatus, StrategicInsights } from "@/lib/types";
import { Btn, Empty, Notice, Progress, SectionHead, dateTimeAr } from "../ui";

export interface InsightsState {
  status: "idle" | "loading" | "ok" | "error";
  data?: StrategicInsights;
  error?: ServiceStatus;
  generatedAt?: string;
}

export default function InsightsView({ a, state, onGenerate }: { a: Analysis | null; state: InsightsState | undefined; onGenerate: () => void }) {
  if (!a)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty title="لا يوجد تحليل بعد">الرؤى الاستراتيجية تُبنى على تحليل موقع فعلي.</Empty>
      </div>
    );
  const labelOf = (k: string) => a.stats.metrics.find((m) => m.key === k)?.label ?? k;
  const rules = ruleObservations(a);
  const missingFields = a.stats.completeness.items.filter((i) => i.total > 0 && i.available < i.total);

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8 lg:px-10">
      <header className="border-b border-line pb-6">
        <div className="tag">STRATEGIC INSIGHTS</div>
        <h1 className="mt-2 text-[40px] font-[900] leading-none">الرؤى الاستراتيجية</h1>
        <p className="mt-3 text-[14px] text-mute">
          {a.study.label} · {activityById(a.study.activityId).label} · <span className="num">{a.study.radiusM}</span> م
        </p>
      </header>

      <div className="grid gap-x-12 gap-y-10 pt-8 lg:grid-cols-[1fr_320px]">
        <div className="space-y-10">
          <Block no="01" title="بيانات المصدر">
            <dl className="grid grid-cols-2 gap-4 text-[13px] sm:grid-cols-4">
              <Fact k="المصدر" v={SOURCE_LABEL[a.dataset.provider]} />
              <Fact k="وقت الجلب" v={dateTimeAr(a.dataset.retrievedAt)} />
              <Fact k="السجلات" v={String(a.dataset.records.length)} num />
              <Fact k="اكتمال البيانات" v={`${a.stats.completeness.score}%`} num />
            </dl>
          </Block>

          <Block no="02" title="المؤشرات المحسوبة">
            <div className="grid gap-x-8 sm:grid-cols-2">
              {a.stats.metrics.map((m) => (
                <div key={m.key} className="flex items-baseline justify-between gap-3 border-b border-line2 py-2 text-[13px]">
                  <span className="text-mute">{m.label}</span>
                  <span className={`num font-semibold ${m.value == null ? "text-[11.5px] text-dim" : ""}`}>{m.value == null ? "غير متوفر" : m.display}</span>
                </div>
              ))}
            </div>
            <div className="mt-5">
              <div className="mb-2 text-[12px] font-bold text-mute">ملاحظات آلية من المؤشرات</div>
              <ul className="space-y-2">
                {rules.map((o) => (
                  <li key={o.text} className="flex gap-2 text-[13.5px] leading-relaxed">
                    <span className="mt-2 size-1.5 shrink-0 bg-ink" />
                    {o.text}
                  </li>
                ))}
              </ul>
            </div>
          </Block>

          <Block
            no="03"
            title="الملاحظات التحليلية"
            aside={
              state?.status === "ok" ? (
                <Btn className="!p-0 text-[12px]" onClick={onGenerate}>
                  <RefreshCw size={12} /> إعادة الإعداد
                </Btn>
              ) : null
            }
          >
            {!state || state.status === "idle" ? (
              <div className="space-y-3">
                <p className="text-[13px] text-mute">يقرأ المحلل الاستراتيجي المؤشرات أعلاه ويربط كل ملاحظة بالدليل الذي تستند إليه.</p>
                <Btn variant="primary" onClick={onGenerate}>
                  إعداد القراءة التحليلية
                </Btn>
              </div>
            ) : state.status === "loading" ? (
              <Progress text="جارٍ إعداد القراءة التحليلية" />
            ) : state.status === "error" ? (
              <Notice tone="risk">
                <div className="font-bold">المحلل الاستراتيجي غير متاح حاليًا: {STATE_TEXT[state.error?.state ?? "unknown"]}</div>
                <div className="mt-1 text-mute">المؤشرات المحسوبة والملاحظات الآلية أعلاه تبقى صالحة لأنها لا تعتمد على الذكاء الاصطناعي.</div>
                <Btn variant="line" className="mt-2" onClick={onGenerate}>
                  إعادة المحاولة
                </Btn>
              </Notice>
            ) : (
              <div className="space-y-7">
                <p className="border-s-2 border-blue ps-4 text-[16px] leading-[1.9]">{state.data!.executiveSummary}</p>
                <Items title="ملاحظات" items={state.data!.observations} labelOf={labelOf} />
                <Items title="فرص التميز المحتملة" items={state.data!.opportunities} labelOf={labelOf} />
                <Items title="المخاطر" items={state.data!.risks} labelOf={labelOf} risk />
                <div className="text-[11px] text-dim">أُعدّت في {dateTimeAr(state.generatedAt!)} — صياغة آلية من بيانات المصدر، تحقّق منها قبل اتخاذ القرار.</div>
              </div>
            )}
          </Block>

          <Block no="04" title="الفرضيات">
            {state?.status === "ok" && state.data!.hypotheses.length ? (
              <ol className="space-y-3">
                {state.data!.hypotheses.map((h, i) => (
                  <li key={i} className="grid grid-cols-[28px_1fr] gap-2 text-[13.5px]">
                    <span className="num text-dim">{String(i + 1).padStart(2, "0")}</span>
                    <span>
                      {h.text}
                      <span className="mt-1 block text-[12px] text-mute">طريقة التحقق: {h.howToVerify}</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[13px] text-mute">تظهر بعد إعداد القراءة التحليلية.</p>
            )}
          </Block>

          <Block no="05" title="التوصيات">
            {state?.status === "ok" && state.data!.recommendations.length ? <Items items={state.data!.recommendations} labelOf={labelOf} /> : null}
            <div className="mt-4">
              <div className="mb-2 text-[12px] font-bold text-mute">خطوات تحقق قبل القرار</div>
              <ol className="space-y-1.5">
                {VERIFICATION_STEPS.map((s, i) => (
                  <li key={s} className="grid grid-cols-[28px_1fr] text-[13px]">
                    <span className="num text-dim">{String(i + 1).padStart(2, "0")}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
          </Block>
        </div>

        <aside className="space-y-8 lg:border-s lg:border-line lg:ps-8">
          <Block no="06" title="المعلومات غير المتوفرة">
            <ul className="space-y-2 text-[13px]">
              {UNAVAILABLE_DATA.map((x) => (
                <li key={x} className="flex gap-2">
                  <span className="mt-[7px] h-px w-3 shrink-0 bg-red" />
                  {x}
                </li>
              ))}
              {missingFields.map((f) => (
                <li key={f.label} className="flex gap-2 text-mute">
                  <span className="mt-[7px] h-px w-3 shrink-0 bg-mute" />
                  {f.label}: متوفر لـ <span className="num">{f.available}</span> من <span className="num">{f.total}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-line pt-3 text-[12px] leading-relaxed text-mute">
              بدون هذه البيانات لا يمكن إكمال دراسة جدوى استثمارية؛ ما يُعرض هنا تقييم استكشافي للمشهد التنافسي.
            </p>
          </Block>
        </aside>
      </div>
    </div>
  );
}

function Block({ no, title, aside, children }: { no: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <SectionHead no={no} title={title} aside={aside} />
      {children}
    </section>
  );
}

function Fact({ k, v, num }: { k: string; v: string; num?: boolean }) {
  return (
    <div>
      <dt className="text-[11.5px] text-mute">{k}</dt>
      <dd className={`mt-1 font-semibold ${num ? "num text-[20px]" : "text-[13px]"}`}>{v}</dd>
    </div>
  );
}

function Items({ title, items, labelOf, risk }: { title?: string; items: EvidenceItem[]; labelOf: (k: string) => string; risk?: boolean }) {
  if (!items.length) return null;
  return (
    <div>
      {title && <div className="mb-2 text-[12px] font-bold text-mute">{title}</div>}
      <ul className="space-y-3">
        {items.map((it, i) => (
          <li key={i} className={`border-s-2 ps-3 ${risk ? "border-red" : "border-line"}`}>
            <div className="text-[13.5px] leading-relaxed">{it.text}</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {it.evidence.map((e) => (
                <span key={e} className="bg-s2 px-1.5 py-0.5 text-[10.5px] text-mute">
                  الدليل: {labelOf(e)}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
