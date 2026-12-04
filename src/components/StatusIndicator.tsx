"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useConnections } from "@/lib/connection";
import { STATE_TEXT, stateTone } from "@/lib/status";
import { StateBadge, timeAr } from "./ui";

export default function StatusIndicator({ onProbe, probing }: { onProbe: () => void; probing: boolean }) {
  const services = Object.values(useConnections());
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const core = services.filter((s) => ["internet", "maps", "places", "osm", "gemini", "openrouter"].includes(s.id));
  const bad = core.filter((s) => stateTone(s.status.state) === "bad").length;
  const ok = core.filter((s) => s.status.state === "ok" || s.status.state === "empty").length;
  const summary = bad ? `${bad} خدمة متعذرة` : ok ? `${ok} خدمات متصلة` : "لم يتم التحقق بعد";

  return (
    <div ref={ref} className="relative h-full">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-full items-center gap-2 px-3 text-[12.5px] text-mute hover:text-ink">
        <span className="flex gap-[3px]" aria-hidden="true">
          {core.map((s) => {
            const t = stateTone(s.status.state);
            return <span key={s.id} className={`h-3 w-[3px] ${t === "ok" ? "bg-blue" : t === "bad" ? "bg-red" : t === "warn" ? "bg-mute" : "bg-line"}`} />;
          })}
        </span>
        <span className="max-lg:hidden">{summary}</span>
      </button>
      {open && (
        <div className="absolute end-0 top-full z-40 w-[360px] max-w-[92vw] border border-line bg-track">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="text-[13.5px] font-bold">حالة الاتصال ومصادر البيانات</span>
            <button onClick={onProbe} disabled={probing} className="flex items-center gap-1.5 text-[12px] text-blue disabled:opacity-50">
              <RefreshCw size={13} className={probing ? "animate-spin" : ""} />
              تحقق الآن
            </button>
          </div>
          <ul>
            {services.map((s) => (
              <li key={s.id} className="border-b border-line2 px-4 py-2.5 last:border-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium">{s.label}</div>
                    <div className="truncate text-[10.5px] text-dim">{s.provider}</div>
                  </div>
                  <div className="shrink-0 text-end">
                    <StateBadge state={s.status.state} small />
                    <div className="mt-0.5 text-[10.5px] text-dim">
                      آخر نجاح: <span className="num">{timeAr(s.lastSuccess)}</span>
                    </div>
                  </div>
                </div>
                {s.note && <div className="mt-1 text-[11px] leading-relaxed text-mute">{s.note}</div>}
                {(s.id === "gemini" || s.id === "openrouter") && s.status.code && stateTone(s.status.state) === "ok" && (
                  <div className="mt-1 text-[10.5px] leading-relaxed text-mute" dir="auto">
                    {/\/|gemini-/.test(s.status.code) ? "النموذج المستخدم: " : ""}
                    <span className="num text-ink">{s.status.code}</span>
                    {s.status.detail && <div className="text-dim">{s.status.detail}</div>}
                  </div>
                )}
                {s.status.code && stateTone(s.status.state) !== "ok" && (
                  <div className="mono mt-1 space-y-0.5 text-[10px] leading-relaxed text-dim" dir="auto">
                    <div>{s.status.code}</div>
                    {s.status.detail && <div className="break-words">{s.status.detail}</div>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-4 py-2 text-[10.5px] leading-relaxed text-dim">
            الحالة مبنية على آخر طلب فعلي أو تحقق يدوي، ولا تعني توفر الخدمة باستمرار. «{STATE_TEXT.idle}» يعني عدم وجود طلب حتى الآن.
          </div>
        </div>
      )}
    </div>
  );
}
