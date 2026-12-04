"use client";
// رسوم بيانية مصممة لكل سؤال تحليلي — SVG/CSS خفيفة بدون مكتبات.
// قاعدة: لا يُعرض الرسم إذا كانت البيانات غير كافية، ويُذكر المصدر والقيم المفقودة دائمًا.
import { isHighRated } from "@/lib/stats";
import type { Distribution, Metric, PlaceRecord } from "@/lib/types";

export function BigNumber({ value, unit, label, sub }: { value: string; unit?: string; label: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="label">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={`num font-bold leading-none ${value === "غير متوفر" ? "text-[17px] text-mute [font-family:var(--font-ar)]" : "text-[30px]"}`}>{value}</span>
        {unit && value !== "غير متوفر" && <span className="text-[12px] text-mute">{unit}</span>}
      </div>
      {sub && <div className="mt-1 text-[11px] text-dim">{sub}</div>}
    </div>
  );
}

export function MetricLine({ m, onInspect }: { m: Metric; onInspect?: (m: Metric) => void }) {
  return (
    <button
      onClick={() => onInspect?.(m)}
      className="group flex w-full items-baseline justify-between gap-3 border-b border-line2 py-2 text-start hover:bg-s1"
    >
      <span className="text-[13px] text-ink/90">{m.label}</span>
      <span className="flex items-baseline gap-1.5">
        <span className={`num text-[14px] font-semibold ${m.value == null ? "text-mute" : ""}`}>{m.value == null ? "غير متوفر" : m.display}</span>
        {m.value != null && !m.display.includes(m.unit) && <span className="text-[11px] text-mute">{m.unit}</span>}
      </span>
    </button>
  );
}

/** أعمدة أفقية لتوزيع — مع عدد القيم المفقودة */
export function HBars({ d, color = "var(--color-blue)", source, minTotal = 3 }: { d: Distribution; color?: string; source: string; minTotal?: number }) {
  const known = d.bins.reduce((s, b) => s + b.count, 0);
  const max = Math.max(1, ...d.bins.map((b) => b.count));
  return (
    <figure className="space-y-2">
      <figcaption className="flex items-baseline justify-between">
        <span className="text-[13px] font-bold">{d.label}</span>
        <span className="text-[11px] text-mute">
          الوحدة: {d.unit} · <span className="num">{known}</span> من <span className="num">{d.total}</span>
        </span>
      </figcaption>
      {known < minTotal ? (
        <div className="border border-dashed border-line px-3 py-4 text-center text-[12px] text-mute">البيانات غير كافية لعرض هذا التوزيع.</div>
      ) : (
        <div className="space-y-1.5">
          {d.bins.map((b) => (
            <div key={b.label} className="grid grid-cols-[88px_1fr_32px] items-center gap-2">
              <span className="num truncate text-end text-[11.5px] text-mute">{b.label}</span>
              <div className="h-[10px] bg-s2">
                <div className="h-full" style={{ width: `${(b.count / max) * 100}%`, background: color }} />
              </div>
              <span className="num text-[12px]">{b.count}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-between text-[10.5px] text-dim">
        <span>المصدر: {source}</span>
        {d.missing > 0 && (
          <span>
            غير متوفر لـ <span className="num">{d.missing}</span> منشأة
          </span>
        )}
      </div>
    </figure>
  );
}

/** توزّع المنافسين حول الموقع: الاتجاه والمسافة المستقيمة (شمال للأعلى) */
export function RadialPlot({
  records,
  radiusM,
  size = 260,
  selectedId,
  onSelect,
}: {
  records: PlaceRecord[];
  radiusM: number;
  size?: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  const c = size / 2;
  const R = c - 18;
  const comps = records.filter((r) => r.role === "direct" || r.role === "indirect");
  return (
    <figure>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px]" role="img" aria-label="توزع المنافسين حول الموقع حسب الاتجاه والمسافة">
        {[1, 2, 3, 4].map((i) => (
          <circle key={i} cx={c} cy={c} r={(R * i) / 4} fill="none" stroke={i === 4 ? "#444" : "#2a2a2a"} strokeWidth={1} />
        ))}
        <line x1={c} y1={c - R - 6} x2={c} y2={c + R + 6} stroke="#2a2a2a" />
        <line x1={c - R - 6} y1={c} x2={c + R + 6} y2={c} stroke="#2a2a2a" />
        <text x={c} y={11} textAnchor="middle" className="fill-mute" style={{ font: "500 10px var(--font-mono)" }}>
          N
        </text>
        {comps.map((p) => {
          const rr = Math.min(1, p.distanceM / radiusM) * R;
          const a = (p.bearingDeg * Math.PI) / 180;
          const x = c + rr * Math.sin(a);
          const y = c - rr * Math.cos(a);
          const hi = isHighRated(p);
          const sel = p.id === selectedId;
          return (
            <g key={p.id} onClick={() => onSelect?.(p.id)} className="cursor-pointer">
              {p.role === "indirect" ? (
                <circle cx={x} cy={y} r={sel ? 6 : 3.6} fill="none" stroke="#7d7ad6" strokeWidth={1.6} />
              ) : (
                <circle cx={x} cy={y} r={sel ? 6 : hi ? 4.6 : 3.6} fill="#33A0D1" stroke={hi || sel ? "#fff" : "none"} strokeWidth={1.4} />
              )}
            </g>
          );
        })}
        <rect x={c - 4.5} y={c - 4.5} width={9} height={9} fill="#fff" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[10.5px] text-dim">
        <span>
          الحلقات كل <span className="num">{Math.round(radiusM / 4)}</span> م · مسافات مستقيمة
        </span>
        <span>الشمال للأعلى</span>
      </figcaption>
    </figure>
  );
}

/** شريط اكتمال البيانات */
export function Completeness({ score, items }: { score: number; items: { label: string; available: number; total: number }[] }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-bold">جودة البيانات واكتمالها</span>
        <span className="num text-[18px] font-bold">{score}%</span>
      </div>
      <div className="space-y-1">
        {items.map((i) => {
          const pct = i.total ? i.available / i.total : 0;
          return (
            <div key={i.label} className="grid grid-cols-[92px_1fr_56px] items-center gap-2 text-[11.5px]">
              <span className="text-mute">{i.label}</span>
              <div className="h-[4px] bg-s2">
                <div className="h-full bg-ink/80" style={{ width: `${pct * 100}%` }} />
              </div>
              <span className="num text-end text-mute">
                {i.available}/{i.total}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** مقياس 0–100 أفقي رفيع */
export function ScoreBar({ value, color = "var(--color-blue)" }: { value: number | null; color?: string }) {
  return (
    <div className="relative h-[6px] bg-s2">
      {value != null && <div className="absolute inset-y-0 start-0" style={{ width: `${value}%`, background: color }} />}
      {[25, 50, 75].map((t) => (
        <span key={t} className="absolute inset-y-0 w-px bg-track" style={{ insetInlineStart: `${t}%` }} />
      ))}
    </div>
  );
}
