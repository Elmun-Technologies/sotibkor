/**
 * Foydalanuvchining o'z mahsuloti (onboarding/profil: product, usp, audience)
 * persona va baholovchi promptiga xavfsiz qo'shiladi. Profil sahifasi "AI mijoz
 * shu ma'lumotni ishlatadi" deb va'da qiladi — avval bu maydonlar hech qayerda
 * ishlatilmasdi.
 *
 * Matn foydalanuvchiniki, shuning uchun: uzunlik cheklanadi, teglar va boshqaruv
 * belgilari olib tashlanadi, promptda `<mahsulot>` ichida "faqat ma'lumot" deb beriladi.
 */

export interface OwnProductInput {
  product?: unknown;
  usp?: unknown;
  audience?: unknown;
}

export interface OwnProduct {
  product: string;
  usp: string;
  audience: string;
  [key: string]: string;
}

const LIMITS = { product: 160, usp: 300, audience: 200 } as const;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[<>{}]/g, "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Mahsulot nomi bo'lmasa — null (soha namunasi ishlatiladi). */
export function buildOwnProduct(input: unknown): OwnProduct | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as OwnProductInput;
  const product = clean(raw.product, LIMITS.product);
  if (product.length < 2) return null;
  return {
    product,
    usp: clean(raw.usp, LIMITS.usp) || "—",
    audience: clean(raw.audience, LIMITS.audience) || "—",
  };
}

/** Baholovchi uchun bir qatorli tavsif. */
export function describeOwnProduct(own: OwnProduct): string {
  const extra = [
    own.usp !== "—" ? `ustunligi: ${own.usp}` : "",
    own.audience !== "—" ? `mijoz: ${own.audience}` : "",
  ].filter(Boolean);
  return extra.length ? `${own.product} (${extra.join("; ")})` : own.product;
}
