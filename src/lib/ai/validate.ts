// التحقق من استجابة الرؤى المنظمة قبل عرضها: أنواع صحيحة، أطوال محدودة،
// وكل عنصر يجب أن يستند لمؤشر موجود فعلًا (وإلا يُحذف).
import type { EvidenceItem, StrategicInsights } from "../types";

const str = (v: unknown, max = 600) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function items(v: unknown, keys: Set<string>, requireEvidence: boolean, max = 6): EvidenceItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => {
      const o = x as { text?: unknown; evidence?: unknown };
      const evidence = Array.isArray(o.evidence) ? o.evidence.filter((e): e is string => typeof e === "string" && keys.has(e)) : [];
      return { text: str(o.text), evidence: [...new Set(evidence)] };
    })
    .filter((x) => x.text && (!requireEvidence || x.evidence.length > 0))
    .slice(0, max);
}

export function validateInsights(raw: unknown, metricKeys: string[]): StrategicInsights | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const keys = new Set(metricKeys);
  const out: StrategicInsights = {
    executiveSummary: str(r.executiveSummary, 900),
    observations: items(r.observations, keys, true),
    opportunities: items(r.opportunities, keys, true),
    risks: items(r.risks, keys, true),
    recommendations: items(r.recommendations, keys, true),
    hypotheses: Array.isArray(r.hypotheses)
      ? r.hypotheses
          .map((h) => ({ text: str((h as { text?: unknown }).text), howToVerify: str((h as { howToVerify?: unknown }).howToVerify, 300) }))
          .filter((h) => h.text)
          .slice(0, 5)
      : [],
  };
  if (!out.executiveSummary && !out.observations.length) return null;
  return out;
}

export const INSIGHTS_SCHEMA = {
  type: "OBJECT",
  properties: {
    executiveSummary: { type: "STRING" },
    observations: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, evidence: { type: "ARRAY", items: { type: "STRING" } } }, required: ["text", "evidence"] } },
    opportunities: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, evidence: { type: "ARRAY", items: { type: "STRING" } } }, required: ["text", "evidence"] } },
    risks: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, evidence: { type: "ARRAY", items: { type: "STRING" } } }, required: ["text", "evidence"] } },
    hypotheses: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, howToVerify: { type: "STRING" } }, required: ["text", "howToVerify"] } },
    recommendations: { type: "ARRAY", items: { type: "OBJECT", properties: { text: { type: "STRING" }, evidence: { type: "ARRAY", items: { type: "STRING" } } }, required: ["text", "evidence"] } },
  },
  required: ["executiveSummary", "observations", "opportunities", "risks", "hypotheses", "recommendations"],
};
