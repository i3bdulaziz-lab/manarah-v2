"use client";
// حالة الاتصال المستقلة لكل خدمة — تُحدَّث من نتائج الطلبات الفعلية فقط.
import { useSyncExternalStore } from "react";
import { status } from "./status";
import type { ServiceState, ServiceStatus } from "./types";

export type ServiceId = "internet" | "maps" | "places" | "geocoding" | "osm" | "routes" | "gemini" | "openrouter";

export interface ServiceEntry {
  id: ServiceId;
  label: string;
  provider: string;
  status: ServiceStatus;
  lastSuccess: string | null;
  note?: string;
}

const initial: Record<ServiceId, ServiceEntry> = {
  internet: { id: "internet", label: "الإنترنت", provider: "المتصفح", status: status("idle"), lastSuccess: null },
  maps: { id: "maps", label: "الخريطة", provider: "Google Maps JavaScript API", status: status("idle"), lastSuccess: null },
  places: { id: "places", label: "بيانات المنشآت", provider: "Google Places API (New)", status: status("idle"), lastSuccess: null },
  geocoding: { id: "geocoding", label: "البحث عن المواقع", provider: "Google Places / Nominatim", status: status("idle"), lastSuccess: null },
  osm: { id: "osm", label: "المصدر البديل", provider: "OpenStreetMap (Overpass)", status: status("idle"), lastSuccess: null },
  routes: {
    id: "routes",
    label: "المسارات وزمن الوصول",
    provider: "Google Routes API",
    status: status("not_configured", { code: "DISABLED" }),
    lastSuccess: null,
    note: "غير مفعّل: لا توجد وجهة مرجعية موثقة لحساب زمن الوصول، والمسافات المعروضة مستقيمة.",
  },
  gemini: { id: "gemini", label: "المحلل الاستراتيجي", provider: "Gemini API — المزود الأساسي", status: status("idle"), lastSuccess: null },
  openrouter: { id: "openrouter", label: "المحلل الاحتياطي", provider: "OpenRouter — نماذج مجانية فقط", status: status("idle"), lastSuccess: null },
};

let state = initial;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setService(id: ServiceId, st: ServiceStatus | ServiceState, patch: Partial<ServiceEntry> = {}) {
  const s = typeof st === "string" ? status(st) : st;
  const prev = state[id];
  state = {
    ...state,
    [id]: { ...prev, ...patch, status: s, lastSuccess: s.state === "ok" || s.state === "empty" || s.state === "partial" ? s.at : prev.lastSuccess },
  };
  emit();
}

export function useConnections() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => initial
  );
}

export const getConnections = () => state;
