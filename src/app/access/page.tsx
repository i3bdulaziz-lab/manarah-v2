import { BRAND } from "@/lib/brand";
import { BrandMark } from "@/components/Brand";

export const metadata = { title: `الوصول — ${BRAND.nameAr}` };

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-track px-4 text-ink">
      <form method="POST" action="/api/access" className="w-full max-w-sm space-y-5 border border-line p-8">
        <div className="flex items-center gap-3">
          <BrandMark size={32} />
          <div>
            <div className="text-[22px] font-[900]">{BRAND.nameAr}</div>
            <div className="text-[12px] text-mute">{BRAND.descriptionAr}</div>
          </div>
        </div>
        <p className="text-[13px] text-mute">هذه نسخة تطوير محمية. أدخل رمز الوصول للمتابعة.</p>
        <label className="block">
          <span className="label">رمز الوصول</span>
          <input name="code" type="password" required autoComplete="current-password" className="mt-1 w-full border border-line bg-s1 px-3 py-2.5 text-[14px] outline-none focus:border-blue" />
        </label>
        {e && <p className="border-s-2 border-red ps-2 text-[12.5px]">الرمز غير صحيح.</p>}
        <button className="w-full bg-blue py-2.5 text-[14px] font-bold text-black">دخول</button>
      </form>
    </main>
  );
}
