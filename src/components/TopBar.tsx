"use client";

import { MessagesSquare } from "lucide-react";
import { SECTIONS, type SectionId } from "@/lib/brand";
import { Wordmark } from "./Brand";
import StatusIndicator from "./StatusIndicator";

interface Props {
  section: SectionId;
  setSection: (s: SectionId) => void;
  compareCount: number;
  analystOpen: boolean;
  toggleAnalyst: () => void;
  onProbe: () => void;
  probing: boolean;
}

export default function TopBar(p: Props) {
  return (
    <header className="no-print relative z-30 flex h-[52px] shrink-0 items-stretch border-b border-line bg-track">
      <div className="flex items-center border-e border-line px-4 max-md:px-2.5">
        <Wordmark compact />
      </div>
      <nav aria-label="الأقسام" className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
        {SECTIONS.map((s) => {
          const active = p.section === s.id;
          return (
            <button
              key={s.id}
              onClick={() => p.setSection(s.id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex shrink-0 items-center gap-2 px-4 text-[13.5px] max-md:gap-1 max-md:px-2.5 max-md:text-[12.5px] transition-colors ${active ? "text-ink" : "text-mute hover:text-ink"}`}
            >
              <span className={`num text-[10.5px] ${active ? "text-blue" : "text-dim"}`}>{s.no}</span>
              <span className={active ? "font-bold" : "font-medium"}>{s.label}</span>
              {s.id === "compare" && p.compareCount > 0 && <span className="num text-[11px] text-blue">({p.compareCount})</span>}
              {active && <span className="absolute inset-x-3 bottom-0 h-[2px] bg-blue" />}
            </button>
          );
        })}
      </nav>
      <div className="flex shrink-0 items-center gap-1 border-s border-line px-2 max-md:px-0">
        <StatusIndicator onProbe={p.onProbe} probing={p.probing} />
        <button
          onClick={p.toggleAnalyst}
          aria-pressed={p.analystOpen}
          className={`flex h-full items-center gap-2 px-3 text-[13px] ${p.analystOpen ? "text-ink" : "text-mute hover:text-ink"}`}
        >
          <MessagesSquare size={16} />
          <span className="max-md:hidden">المحلل الاستراتيجي</span>
        </button>
      </div>
    </header>
  );
}
