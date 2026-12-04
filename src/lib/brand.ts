// إعدادات الهوية المركزية — أي تغيير في الاسم أو الألوان يتم من هنا فقط.
export const BRAND = {
  nameAr: "منارة",
  nameEn: "MANARAH",
  taglineAr: "رؤية أوضح. قرار أدق.",
  taglineEn: "Clearer insights. Smarter decisions.",
  descriptionAr: "منصة الذكاء المكاني وتحليل الأسواق.",
  descriptionEn: "Spatial & Market Intelligence Platform.",
  version: "V2",
  colors: {
    track: "#141414",
    lightBlue: "#33A0D1",
    darkBlue: "#373485",
    red: "#C52B30",
    white: "#FFFFFF",
    secondary: "#A0A0A0",
    divider: "#333333",
  },
} as const;

export const SECTIONS = [
  { id: "explore", no: "01", label: "استكشاف السوق" },
  { id: "evaluate", no: "02", label: "تقييم المواقع" },
  { id: "competition", no: "03", label: "المشهد التنافسي" },
  { id: "compare", no: "04", label: "مقارنة المواقع" },
  { id: "insights", no: "05", label: "الرؤى الاستراتيجية" },
  { id: "reports", no: "06", label: "التقارير" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];
