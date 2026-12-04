"use client";
// عدد منشآت النشاط المطابقة المرصودة فعليًا داخل الدائرة — من سجلات المصدر مباشرة، بلا تقدير أو ذكاء اصطناعي.
import { useState } from "react";
import { ChevronDown, ExternalLink, Loader2 } from "lucide-react";
import { activityById } from "@/lib/activities";
import { SOURCE_LABEL, competitorsOf, relatedOf, resultLimit } from "@/lib/stats";
import type { Analysis } from "@/lib/types";
import { Notice } from "../ui";

export default function MatchCount({
  a,
  refreshing,
  selectedId,
  onSelect,
}: {
  a: Analysis;
  refreshing: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const act = activityById(a.study.activityId);
  const list = competitorsOf(a.dataset); // مرتبة بالمسافة من التطبيع
  const related = relatedOf(a.dataset).length;
  const lim = resultLimit(a.dataset);
  const google = a.dataset.provider !== "osm";

  return (
    <section className="space-y-3" aria-busy={refreshing}>
      <div className="label">عدد {act.label} المرصودة داخل الدائرة</div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="match-list"
        disabled={list.length === 0}
        className={`group flex w-full items-end justify-between gap-3 border border-line px-4 py-3 text-start transition-colors enabled:hover:border-blue ${refreshing ? "opacity-50" : ""}`}
      >
        <span className="flex items-baseline gap-2">
          <span className="num text-[44px] font-bold leading-none">{list.length.toLocaleString("en-US")}</span>
          <span className="text-[13px] text-mute">{lim.capped ? "على الأقل" : "منشأة"}</span>
        </span>
        <span className="flex items-center gap-1 pb-1 text-[12px] text-blue">
          {refreshing ? (
            <>
              <Loader2 size={13} className="animate-spin" /> جارٍ إعادة الاحتساب
            </>
          ) : list.length ? (
            <>
              {open ? "إخفاء القائمة" : "عرض القائمة"}
              <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
            </>
          ) : null}
        </span>
      </button>

      <div className="text-[11.5px] leading-relaxed text-mute">
        نصف القطر <span className="num">{a.study.radiusM.toLocaleString("en-US")}</span> م · المصدر: {SOURCE_LABEL[a.dataset.provider]}
        <br />
        يُحتسب فقط ما نوعه الأساسي ضمن فئات «{act.label}»، بعد إزالة التكرار.
        {related > 0 && (
          <>
            {" "}
            استُبعدت <span className="num">{related}</span> منشأة ذات صلة نوعها الأساسي مختلف.
          </>
        )}
      </div>

      {list.length === 0 && <Notice tone="muted">لم يتم العثور على نتائج ضمن نطاق البحث.</Notice>}

      {lim.capped ? (
        <Notice tone="risk">
          <div className="font-bold">النتائج محدودة ولا تمثل حصرًا شاملًا</div>
          <div className="mt-1 text-mute">
            {google ? "يعيد Google Places" : "أعاد المصدر"} <span className="num">{lim.perRequest}</span> نتيجة كحد أقصى لكل طلب، وبلغ أحد طلبات {act.label} هذا
            الحد. العدد الفعلي داخل الدائرة قد يكون أكبر؛ جرّب نطاقًا أصغر لرصد أدق.
          </div>
        </Notice>
      ) : google ? (
        <Notice tone="muted">
          العدد يمثل ما أرجعه Google Places فقط (حد <span className="num">{lim.perRequest}</span> نتيجة لكل طلب)، وليس حصرًا رسميًا لكل المنشآت القائمة.
        </Notice>
      ) : (
        <Notice tone="muted">العدد يمثل ما هو مسجل في OpenStreetMap فقط، وتغطيته في السعودية متفاوتة.</Notice>
      )}

      {open && list.length > 0 && (
        <ol id="match-list" className="max-h-[360px] overflow-y-auto border-t border-line">
          {list.map((r, i) => {
            const sel = selectedId === r.id;
            return (
              <li key={r.id} className={`border-b border-line2 ${sel ? "bg-s2" : ""}`}>
                <button onClick={() => onSelect(sel ? null : r.id)} aria-pressed={sel} className="grid w-full grid-cols-[24px_1fr_auto] items-start gap-2 py-2.5 text-start hover:bg-s1">
                  <span className="num pt-0.5 text-[11px] text-dim">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{r.name || "الاسم غير متوفر"}</span>
                    <span className="mt-0.5 block text-[11px] text-dim">
                      <span className="num">{r.distanceM.toLocaleString("en-US")}</span> م عن الموقع (خط مستقيم)
                    </span>
                  </span>
                  <span className="text-end">
                    {r.rating == null ? (
                      <span className="text-[11px] text-mute">التقييم غير متوفر</span>
                    ) : (
                      <>
                        <span className="num block text-[14px] font-bold">{r.rating.toFixed(1)}</span>
                        <span className="num block text-[10.5px] text-dim">{r.ratingCount?.toLocaleString("en-US") ?? "—"} تقييم</span>
                      </>
                    )}
                  </span>
                </button>
                {sel && r.mapsUri && (
                  <a className="mb-2 ms-[32px] flex w-fit items-center gap-1 text-[11.5px] text-blue" href={r.mapsUri} target="_blank" rel="noreferrer">
                    فتح لدى المصدر <ExternalLink size={11} />
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
