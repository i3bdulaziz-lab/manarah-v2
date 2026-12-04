import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Tajawal } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

// خطوط من Google Fonts (ترخيص OFL) — تُستضاف ذاتيًا عبر next/font
const tajawal = Tajawal({ subsets: ["arabic", "latin"], weight: ["400", "500", "700", "800", "900"], variable: "--font-tajawal", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: `${BRAND.nameAr} | ${BRAND.nameEn}`, template: `%s | ${BRAND.nameAr}` },
  description: `${BRAND.descriptionAr} ${BRAND.taglineAr}`,
  applicationName: BRAND.nameEn,
  openGraph: { title: `${BRAND.nameAr} — ${BRAND.nameEn}`, description: `${BRAND.descriptionAr} ${BRAND.taglineAr}`, locale: "ar_SA", type: "website" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#141414", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${tajawal.variable} ${inter.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
