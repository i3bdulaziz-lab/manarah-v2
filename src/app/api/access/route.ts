import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessToken } from "@/lib/access";
import { rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  const limited = rateLimit(req, "access", 6);
  if (limited) return limited;
  const code = process.env.MANARAH_ACCESS_CODE?.trim();
  if (!code) return NextResponse.json({ ok: true });
  const form = await req.formData().catch(() => null);
  const given = String(form?.get("code") ?? "").trim();
  if (given !== code) return NextResponse.redirect(new URL("/access?e=1", req.url), 303);
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(ACCESS_COOKIE, await accessToken(code), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
