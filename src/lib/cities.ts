// مدن سعودية لتوجيه الخريطة وتحسين نتائج البحث فقط (نقطة عرض مرجعية تقريبية).
// لا تُستخدم هذه الإحداثيات في أي حساب تحليلي.
import type { LatLng } from "./types";

export interface City {
  id: string;
  name: string;
  view: LatLng;
}

export const CITIES: City[] = [
  { id: "riyadh", name: "الرياض", view: { lat: 24.7136, lng: 46.6753 } },
  { id: "jeddah", name: "جدة", view: { lat: 21.5433, lng: 39.1728 } },
  { id: "makkah", name: "مكة المكرمة", view: { lat: 21.3891, lng: 39.8579 } },
  { id: "madinah", name: "المدينة المنورة", view: { lat: 24.4672, lng: 39.6112 } },
  { id: "dammam", name: "الدمام", view: { lat: 26.4207, lng: 50.0888 } },
  { id: "khobar", name: "الخبر", view: { lat: 26.2172, lng: 50.1971 } },
  { id: "dhahran", name: "الظهران", view: { lat: 26.2361, lng: 50.0393 } },
  { id: "ahsa", name: "الأحساء", view: { lat: 25.3833, lng: 49.5833 } },
  { id: "jubail", name: "الجبيل", view: { lat: 27.0046, lng: 49.646 } },
  { id: "taif", name: "الطائف", view: { lat: 21.2703, lng: 40.4158 } },
  { id: "abha", name: "أبها", view: { lat: 18.2164, lng: 42.5053 } },
  { id: "khamis", name: "خميس مشيط", view: { lat: 18.3, lng: 42.7333 } },
  { id: "tabuk", name: "تبوك", view: { lat: 28.3835, lng: 36.5662 } },
  { id: "buraidah", name: "بريدة", view: { lat: 26.326, lng: 43.975 } },
  { id: "hail", name: "حائل", view: { lat: 27.5114, lng: 41.7208 } },
  { id: "jazan", name: "جازان", view: { lat: 16.8892, lng: 42.5511 } },
  { id: "najran", name: "نجران", view: { lat: 17.5656, lng: 44.2289 } },
  { id: "yanbu", name: "ينبع", view: { lat: 24.089, lng: 38.0618 } },
  { id: "kharj", name: "الخرج", view: { lat: 24.1556, lng: 47.312 } },
  { id: "albaha", name: "الباحة", view: { lat: 20.0129, lng: 41.4677 } },
  { id: "sakaka", name: "سكاكا", view: { lat: 29.9697, lng: 40.2064 } },
  { id: "arar", name: "عرعر", view: { lat: 30.9753, lng: 41.0381 } },
];

export const cityById = (id: string | null) => CITIES.find((c) => c.id === id) ?? null;

/** حدود تقريبية للمملكة للتحقق من صحة الإحداثيات المدخلة */
export const SAUDI_BOUNDS = { south: 16.0, north: 32.3, west: 34.4, east: 55.7 };
export const inSaudi = (p: LatLng) =>
  p.lat >= SAUDI_BOUNDS.south && p.lat <= SAUDI_BOUNDS.north && p.lng >= SAUDI_BOUNDS.west && p.lng <= SAUDI_BOUNDS.east;
