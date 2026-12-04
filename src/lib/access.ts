// حماية اختيارية برمز وصول (MANARAH_ACCESS_CODE) لمنع استنزاف الحصص المجانية من أطراف خارجية.
export const ACCESS_COOKIE = "manarah_access";

export async function accessToken(code: string) {
  const data = new TextEncoder().encode(`manarah:${code}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
