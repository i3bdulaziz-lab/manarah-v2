import "server-only";
// قراءة جسم طلبات الذكاء الاصطناعي مع حد للحجم وتحقق أساسي من البنية
import type { Analysis } from "../types";

export const MAX_BODY_BYTES = 400_000;

export async function readJson(req: Request): Promise<unknown | null> {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function isAnalysis(v: unknown): v is Analysis {
  const a = v as Analysis;
  return !!a && typeof a.id === "string" && !!a.study && !!a.dataset && Array.isArray(a.dataset.records) && !!a.stats && Array.isArray(a.stats.metrics) && !!a.suitability;
}
