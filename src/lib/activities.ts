// ربط الأنشطة التجارية بفئات المزوّدين.
// coreTypes: أنواع أساسية من جدول Place Types (Table A) في Places API (New).
// extraTypes: أنواع إضافية؛ إذا رفضها المصدر (INVALID_ARGUMENT) يعيد التطبيق الطلب بالأساسية فقط.
// osm: وسوم OpenStreetMap المكافئة (key=value1|value2).
import type { FacilityKind } from "./types";

export interface Activity {
  id: string;
  /** اسم النشاط بصيغة الجمع المعرّفة — يُستخدم في القوائم والعناوين والأعداد */
  label: string;
  /** صيغة المفرد — تُستخدم في الجمل مثل «أقرب مقهى» */
  singular: string;
  coreTypes: string[];
  extraTypes: string[];
  osm: string[];
}

export const ACTIVITIES: Activity[] = [
  { id: "restaurant", label: "المطاعم", singular: "مطعم", coreTypes: ["restaurant"], extraTypes: ["fast_food_restaurant"], osm: ["amenity=restaurant|fast_food|food_court"] },
  { id: "cafe", label: "المقاهي", singular: "مقهى", coreTypes: ["cafe"], extraTypes: ["coffee_shop"], osm: ["amenity=cafe"] },
  { id: "bakery", label: "المخابز ومحلات الحلويات", singular: "مخبز أو محل حلويات", coreTypes: ["bakery"], extraTypes: ["dessert_shop", "confectionery"], osm: ["shop=bakery|pastry|confectionery"] },
  { id: "retail", label: "متاجر التجزئة", singular: "متجر تجزئة", coreTypes: ["clothing_store", "shoe_store", "electronics_store"], extraTypes: ["department_store", "home_goods_store"], osm: ["shop=clothes|shoes|electronics|department_store|variety_store"] },
  { id: "supermarket", label: "الأسواق المركزية والبقالات", singular: "سوق مركزي أو بقالة", coreTypes: ["supermarket", "convenience_store"], extraTypes: ["grocery_store"], osm: ["shop=supermarket|convenience|greengrocer"] },
  { id: "gym", label: "الأندية الرياضية", singular: "نادٍ رياضي", coreTypes: ["gym"], extraTypes: ["fitness_center"], osm: ["leisure=fitness_centre|sports_centre"] },
  { id: "clinic", label: "العيادات الطبية", singular: "عيادة طبية", coreTypes: ["doctor", "dentist"], extraTypes: ["dental_clinic", "medical_lab"], osm: ["amenity=clinic|doctors|dentist"] },
  { id: "pharmacy", label: "الصيدليات", singular: "صيدلية", coreTypes: ["pharmacy"], extraTypes: ["drugstore"], osm: ["amenity=pharmacy"] },
  { id: "car", label: "مراكز خدمات السيارات", singular: "مركز خدمة سيارات", coreTypes: ["car_repair", "car_wash"], extraTypes: [], osm: ["shop=car_repair|tyres", "amenity=car_wash"] },
  { id: "beauty", label: "صالونات ومراكز التجميل", singular: "صالون تجميل", coreTypes: ["beauty_salon", "hair_care"], extraTypes: ["hair_salon", "barber_shop", "nail_salon"], osm: ["shop=beauty|hairdresser|cosmetics"] },
  { id: "hotel", label: "الفنادق والشقق الفندقية", singular: "فندق أو شقة فندقية", coreTypes: ["lodging"], extraTypes: ["hotel"], osm: ["tourism=hotel|apartment|guest_house"] },
  { id: "entertainment", label: "مراكز الترفيه", singular: "مركز ترفيه", coreTypes: ["movie_theater", "bowling_alley", "amusement_park"], extraTypes: ["amusement_center"], osm: ["amenity=cinema", "leisure=amusement_arcade|bowling_alley|trampoline_park"] },
  { id: "education", label: "المنشآت التعليمية", singular: "منشأة تعليمية", coreTypes: ["school", "university"], extraTypes: ["preschool"], osm: ["amenity=school|college|language_school|training|kindergarten"] },
];

export const activityById = (id: string) => ACTIVITIES.find((a) => a.id === id) ?? ACTIVITIES[0];
export const allTypes = (a: Activity) => [...a.coreTypes, ...a.extraTypes];

/** المرافق المحيطة (مولدات حركة) — مجموعتان لأن حد Google هو 20 نتيجة لكل طلب */
export const FACILITY_GROUPS: { purpose: "facilities_a" | "facilities_b"; coreTypes: string[]; extraTypes: string[]; osm: string[] }[] = [
  {
    purpose: "facilities_a",
    coreTypes: ["shopping_mall", "university", "hospital", "lodging"],
    extraTypes: ["corporate_office"],
    osm: ["shop=mall", "amenity=university|hospital", "office=company|government", "tourism=hotel"],
  },
  {
    purpose: "facilities_b",
    coreTypes: ["school", "mosque", "local_government_office"],
    extraTypes: [],
    osm: ["amenity=school|place_of_worship"],
  },
];

export const TRANSIT = {
  coreTypes: ["bus_station", "subway_station", "train_station", "transit_station"],
  extraTypes: ["light_rail_station"],
  osm: ["highway=bus_stop", "public_transport=station|stop_position", "railway=station|halt"],
};

export function facilityKindOf(types: string[], tags?: Record<string, string>): FacilityKind {
  const t = new Set(types);
  if (t.has("shopping_mall") || tags?.shop === "mall") return "mall";
  if (t.has("university") || tags?.amenity === "university") return "university";
  if (t.has("hospital") || tags?.amenity === "hospital") return "hospital";
  if (t.has("lodging") || t.has("hotel") || tags?.tourism === "hotel") return "hotel";
  if (t.has("mosque") || tags?.religion === "muslim" || tags?.amenity === "place_of_worship") return "mosque";
  if (t.has("school") || tags?.amenity === "school") return "school";
  if (t.has("local_government_office") || tags?.office === "government") return "gov";
  return "office";
}

export const FACILITY_LABELS: Record<FacilityKind, string> = {
  mall: "مراكز تسوق",
  office: "مكاتب وشركات",
  university: "جامعات",
  hospital: "مستشفيات",
  hotel: "فنادق",
  school: "مدارس",
  mosque: "جوامع ومساجد",
  gov: "جهات حكومية",
};

export const PRICE_LABELS = ["مجاني", "اقتصادي", "متوسط", "مرتفع", "مرتفع جدًا"];

export const RADII_M = [500, 1000, 1500, 2000, 3000, 5000];
