import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, accessToken } from "./lib/access";

// عند ضبط MANARAH_ACCESS_CODE: كل الصفحات وواجهات API تتطلب رمز الوصول.
export async function proxy(req: NextRequest) {
  const code = process.env.MANARAH_ACCESS_CODE?.trim();
  if (!code) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname === "/access" || pathname === "/api/access" || pathname === "/icon.svg") return NextResponse.next();
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  if (token && token === (await accessToken(code))) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, status: { state: "unauthorized", code: "ACCESS_CODE", at: new Date().toISOString() } }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/access";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
