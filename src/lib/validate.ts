// تحقق من مدخلات الطلبات على الخادم
import { ACTIVITIES } from "./activities";
import type { LatLng } from "./types";

export function validLatLng(v: unknown): v is LatLng {
  const p = v as LatLng;
  return !!p && typeof p.lat === "number" && typeof p.lng === "number" && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

export function parseStudyRequest(body: unknown): { center: LatLng; radiusM: number; activityId: string } | null {
  const b = body as { center?: unknown; radiusM?: unknown; activityId?: unknown };
  if (!b || !validLatLng(b.center)) return null;
  const r = Number(b.radiusM);
  if (!Number.isFinite(r) || r < 200 || r > 5000) return null;
  if (typeof b.activityId !== "string" || !ACTIVITIES.some((a) => a.id === b.activityId)) return null;
  return { center: b.center, radiusM: Math.round(r), activityId: b.activityId };
}

export const MAX_TEXT = 1000;
export const cleanText = (s: unknown, max = MAX_TEXT) =>
  typeof s === "string" ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max) : "";
