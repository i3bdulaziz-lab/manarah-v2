export interface LatLng {
  lat: number;
  lng: number;
}

export type ProviderId = "google-server" | "google-browser" | "osm";

export type ServiceState =
  | "ok"
  | "partial"
  | "loading"
  | "empty"
  | "idle"
  | "offline"
  | "timeout"
  | "network"
  | "invalid_credentials"
  | "unauthorized"
  | "unsupported"
  | "billing"
  | "rate_limited"
  | "quota_exhausted"
  | "outage"
  | "not_configured"
  | "unknown";

/** حالة خدمة/طلب بعد التصنيف — بدون أي نص خام من مزوّد الخدمة */
export interface ServiceStatus {
  state: ServiceState;
  /** رمز تقني مختصر ومنقّى (مثل PERMISSION_DENIED أو HTTP 429) */
  code?: string;
  /** تفاصيل تقنية منقّاة لأغراض التشخيص فقط */
  detail?: string;
  /** عدد الثواني المقترح قبل إعادة المحاولة إن وُجد */
  retryAfterSec?: number;
  at: string;
}

export type PlaceRole = "direct" | "indirect" | "facility" | "transit";

export type FacilityKind = "mall" | "office" | "university" | "hospital" | "hotel" | "school" | "mosque" | "gov";

/** سجل منشأة كما ورد من المصدر — القيم غير المتوفرة تبقى null ولا تتحول إلى صفر */
export interface PlaceRecord {
  id: string;
  source: ProviderId;
  name: string;
  location: LatLng;
  primaryType: string | null;
  types: string[];
  rating: number | null;
  ratingCount: number | null;
  /** 0 مجاني … 4 مرتفع جدًا */
  priceLevel: number | null;
  businessStatus: string | null;
  mapsUri: string | null;
  address: string | null;
  distanceM: number;
  bearingDeg: number;
  role: PlaceRole;
  facilityKind?: FacilityKind;
}

export type QueryPurpose = "competitors_popular" | "competitors_nearest" | "facilities_a" | "facilities_b" | "transit";

export interface QueryLog {
  purpose: QueryPurpose;
  status: ServiceStatus;
  returned: number;
  /** وصل لحد النتائج الأقصى لدى المصدر ⇒ قد توجد منشآت أخرى لم تُرجَع */
  capped: boolean;
  limit: number;
}

export interface FieldSupport {
  rating: boolean;
  ratingCount: boolean;
  priceLevel: boolean;
  businessStatus: boolean;
}

export interface Dataset {
  provider: ProviderId;
  retrievedAt: string;
  center: LatLng;
  radiusM: number;
  activityId: string;
  records: PlaceRecord[];
  queries: QueryLog[];
  fields: FieldSupport;
  /** محاولات مزوّدين سابقين فشلت قبل الوصول لهذا المصدر */
  failedProviders: { provider: ProviderId; status: ServiceStatus }[];
}

export interface Study {
  label: string;
  center: LatLng;
  radiusM: number;
  activityId: string;
  cityId: string | null;
  locationMethod: "search" | "map" | "coordinates" | "city";
}

export interface Metric {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  /** عرض نصي للقيمة (أو «غير متوفر») */
  display: string;
  formula: string;
  inputs: string;
  source: string;
  coverage: { available: number; total: number } | null;
  interpretation: string;
  limitation: string;
}

export interface Distribution {
  key: string;
  label: string;
  unit: string;
  bins: { label: string; count: number }[];
  total: number;
  missing: number;
}

export interface StatsResult {
  metrics: Metric[];
  distributions: Distribution[];
  completeness: { score: number; items: { label: string; available: number; total: number }[] };
}

export interface SuitabilityDimension {
  key: string;
  label: string;
  weight: number;
  score: number | null;
  rationale: string;
  why: string;
}

export interface Suitability {
  status: "ok" | "insufficient";
  total: number | null;
  band: string | null;
  reasons: string[];
  dimensions: SuitabilityDimension[];
}

export interface Analysis {
  id: string;
  study: Study;
  dataset: Dataset;
  stats: StatsResult;
  suitability: Suitability;
  createdAt: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** النموذج الذي أنتج الرد (للعرض فقط؛ لا يُرسل للنموذج) */
  model?: string;
  provider?: "gemini" | "openrouter";
}

export interface EvidenceItem {
  text: string;
  evidence: string[];
}

export interface StrategicInsights {
  executiveSummary: string;
  observations: EvidenceItem[];
  opportunities: EvidenceItem[];
  risks: EvidenceItem[];
  hypotheses: { text: string; howToVerify: string }[];
  recommendations: EvidenceItem[];
}
