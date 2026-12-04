// علامة منارة: نقطة مصدر مربعة يخرج منها شعاع من ثلاثة خطوط (اتجاه/رؤية)، مع خط زوال عمودي (إحداثيات).
import { BRAND } from "@/lib/brand";

export function BrandMark({ size = 28, mono = false }: { size?: number; mono?: boolean }) {
  const c = mono ? ["currentColor", "currentColor", "currentColor"] : [BRAND.colors.lightBlue, BRAND.colors.darkBlue, BRAND.colors.red];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <path d="M14 50 L52 22" stroke={c[0]} strokeWidth="4.5" />
      <path d="M14 50 L50 34" stroke={c[1]} strokeWidth="4.5" />
      <path d="M14 50 L46 44" stroke={c[2]} strokeWidth="4.5" />
      <rect x="9" y="45" width="10" height="10" fill={mono ? "currentColor" : "#fff"} />
      <path d="M14 12 V40" stroke={mono ? "currentColor" : "#fff"} strokeWidth="2" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark size={compact ? 24 : 30} />
      <div className="leading-none">
        <div className="text-[19px] font-[900] tracking-tight">{BRAND.nameAr}</div>
        {!compact && <div className="mt-1 text-[9.5px] font-semibold tracking-[0.32em] text-mute [font-family:var(--font-en)]">{BRAND.nameEn}</div>}
      </div>
    </div>
  );
}

/** الخط الثلاثي — عنصر التوقيع (يُستخدم باعتدال) */
export function RacingLine({ className = "", thickness = 2, gap = 2 }: { className?: string; thickness?: number; gap?: number }) {
  return (
    <div className={`flex flex-col ${className}`} style={{ gap }} aria-hidden="true">
      <span style={{ height: thickness, background: BRAND.colors.lightBlue }} />
      <span style={{ height: thickness, background: BRAND.colors.darkBlue }} />
      <span style={{ height: thickness, background: BRAND.colors.red }} />
    </div>
  );
}

/** منحنى المسار — للغلاف والحالات الفارغة */
export function TrackCurve({ className = "" }: { className?: string }) {
  const paths = [
    { d: "M-20 300 C 120 280, 200 200, 260 120 S 380 10, 520 -10", c: BRAND.colors.lightBlue },
    { d: "M-20 312 C 124 292, 206 210, 268 128 S 386 22, 520 4", c: BRAND.colors.darkBlue },
    { d: "M-20 324 C 128 304, 212 220, 276 136 S 392 34, 520 18", c: BRAND.colors.red },
  ];
  return (
    <svg viewBox="0 0 500 320" preserveAspectRatio="none" className={className} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M-20 ${260 - i * 14} C 110 ${240 - i * 14}, 190 ${170 - i * 12}, 250 ${95 - i * 10} S 370 ${-10 - i * 6}, 520 ${-30 - i * 6}`} stroke="#2c2c2c" strokeWidth="0.8" fill="none" />
      ))}
      {paths.map((p) => (
        <path key={p.c} d={p.d} stroke={p.c} strokeWidth="5" fill="none" />
      ))}
    </svg>
  );
}
