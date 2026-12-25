/** Shaxsiy ma'lumotni matndan olib tashlash (ochiq sahifa va analitika uchun). */

/** Matndan telefon raqami va emailni olib tashlaydi. */
export function stripContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
    // Telefon: kamida 9 ta raqam (yil oralig'i "2025-2026" kabi qisqa sonlarga tegmaydi).
    .replace(/\+?\d[\d\s()-]{6,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "" : m))
    .replace(/\s{2,}/g, " ")
    .trim();
}
