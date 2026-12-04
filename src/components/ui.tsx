"use client";
// عناصر واجهة أساسية بأسلوب هندسي: زوايا حادة، فواصل رفيعة، بدون ظلال أو تدرجات.
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, MinusCircle, XCircle } from "lucide-react";
import { STATE_TEXT, stateTone, type Tone } from "@/lib/status";
import type { ServiceState } from "@/lib/types";

export function SectionHead({ no, title, aside }: { no?: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-line pb-2">
      <div className="flex items-baseline gap-3">
        {no && <span className="tag">{no}</span>}
        <h3 className="text-[15px] font-bold">{title}</h3>
      </div>
      {aside}
    </div>
  );
}

export function Btn({
  children,
  variant = "ghost",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "line" | "danger" }) {
  const v =
    variant === "primary"
      ? "bg-blue text-black font-bold hover:bg-[#4bb0dd]"
      : variant === "line"
      ? "border border-line text-ink hover:border-mute"
      : variant === "danger"
      ? "border border-red/60 text-ink hover:bg-red/15"
      : "text-mute hover:text-ink";
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${v} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex border border-line">
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 px-2 py-2 text-[12.5px] transition-colors ${i ? "border-s border-line" : ""} ${
            value === o.value ? "bg-ink font-bold text-black" : "text-mute hover:bg-s2 hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const TONE_ICON: Record<Tone, typeof CheckCircle2> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  bad: XCircle,
  neutral: CircleDashed,
  busy: Loader2,
};
const TONE_CLS: Record<Tone, string> = { ok: "text-blue", warn: "text-mute", bad: "text-red", neutral: "text-dim", busy: "text-mute" };

/** حالة مع أيقونة ونص (لا تعتمد على اللون وحده) */
export function StateBadge({ state, text, small = false }: { state: ServiceState; text?: string; small?: boolean }) {
  const tone = stateTone(state);
  const Icon = TONE_ICON[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 ${small ? "text-[11.5px]" : "text-[12.5px]"} ${TONE_CLS[tone]}`}>
      <Icon size={small ? 12 : 14} className={tone === "busy" ? "animate-spin" : ""} aria-hidden="true" />
      <span className={tone === "warn" ? "text-ink" : ""}>{text ?? STATE_TEXT[state]}</span>
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "risk" | "muted"; children: React.ReactNode }) {
  const cls = tone === "risk" ? "border-red" : tone === "muted" ? "border-line" : "border-blue";
  const Icon = tone === "risk" ? AlertTriangle : MinusCircle;
  return (
    <div className={`flex gap-2.5 border-s-2 ${cls} bg-s1 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink/90`}>
      <Icon size={14} className={`mt-0.5 shrink-0 ${tone === "risk" ? "text-red" : "text-mute"}`} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line px-5 py-8 text-center">
      <div className="text-[14px] font-bold">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-sm text-[12.5px] leading-relaxed text-mute">{children}</div>}
    </div>
  );
}

/** شريط تحميل دقيق */
export function Progress({ text }: { text: string }) {
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <div className="relative h-[2px] overflow-hidden bg-line">
        <div className="sweep absolute inset-y-0 w-1/3 bg-blue" />
      </div>
      <div className="text-[12px] text-mute">{text}</div>
    </div>
  );
}

export const timeAr = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "2-digit", minute: "2-digit" }) : "—";
export const dateTimeAr = (iso: string) =>
  new Date(iso).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
