/**
 * O'zbekcha (lotin) matnni tozalash — LLM javobi, STT natijasi va TTS kirishi uchun.
 *
 * Nega kerak:
 *  - Model (ayniqsa kichik modellar) "h" o'rniga "x" yozadi: "xozir", "raxmat",
 *    "xam" — TTS ularni [x] deb o'qiydi va mijoz "AI" bo'lib eshitiladi.
 *    Teskari xato ham bor: "hato", "harajat" (to'g'risi "xato", "xarajat").
 *  - Apostrof turli belgilar bilan keladi (‘ ’ ` ʻ ʼ ´) — TTS va qidiruv uchun
 *    bitta shaklga keltiramiz.
 *  - Model ba'zan kirillga o'tib ketadi — lotinga o'giramiz (ҳ→h, х→x, қ→q...).
 *
 * Faqat aniq, bir ma'noli so'zlar tuzatiladi: "xarid", "xamir", "xavotir",
 * "zaxira", "taxmin" kabi to'g'ri x-so'zlarga tegilmaydi (testlar bor).
 */

/** O'zbek apostrofining barcha uchraydigan variantlari. */
const APOS_CLASS = "'‘’`´ʻʼ′";
const APOS_RE = new RegExp(`[${APOS_CLASS}]`, "g");
/** So'z: harflar + apostrof (o'zi, g'oya, ma'lum) + defis ichida emas. */
const WORD_RE = new RegExp(`[\\p{L}${APOS_CLASS}]+`, "gu");

/** Apostroflarni ASCII "'" ga keltiradi (loyiha bo'yicha yagona shakl). */
export function normalizeApostrophes(text: string, target = "'"): string {
  return text.replace(APOS_RE, (ch, offset: number, whole: string) => {
    // Faqat harf yonidagi belgini o'zgartiramiz (qo'shtirnoq vazifasidagi
    // ‘...’ ham harf yonida bo'ladi — u ham "'" bo'lsa zarari yo'q).
    const prev = whole[offset - 1] ?? "";
    const next = whole[offset + 1] ?? "";
    return /\p{L}/u.test(prev) || /\p{L}/u.test(next) ? target : ch;
  });
}

// ---------------------------------------------------------------------------
// Kirill → lotin (o'zbek imlosi bo'yicha)
// ---------------------------------------------------------------------------

const CYR_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ж: "j", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t",
  у: "u", ф: "f", х: "x", ҳ: "h", қ: "q", ғ: "g'", ў: "o'", ч: "ch", ш: "sh",
  щ: "sh", ц: "ts", ы: "i", э: "e", ю: "yu", я: "ya", ё: "yo", ъ: "'", ь: "",
};
const CYR_RE = /[\u0400-\u04FF]/;

function translitWord(word: string): string {
  let out = "";
  const chars = Array.from(word);
  chars.forEach((ch, i) => {
    const lower = ch.toLowerCase();
    let lat: string;
    if (lower === "е") {
      // So'z boshida va unlidan keyin "ye": ертага → yertaga, кейин → keyin.
      const prev = (chars[i - 1] ?? "").toLowerCase();
      lat = i === 0 || "аеёиоуўэюяъь".includes(prev) ? "ye" : "e";
    } else {
      lat = CYR_MAP[lower] ?? ch;
    }
    if (ch !== lower && lat.length > 0) {
      lat = lat[0].toUpperCase() + lat.slice(1);
    }
    out += lat;
  });
  return out;
}

/** Kirill harflari bo'lsa — lotinga o'giradi, aks holda matnni o'zgartirmaydi. */
export function cyrillicToLatin(text: string): string {
  if (!CYR_RE.test(text)) return text;
  return text.replace(/[\u0400-\u04FF]+/g, translitWord);
}

// ---------------------------------------------------------------------------
// h / x imlo tuzatish
// ---------------------------------------------------------------------------

/** Butun so'z mosligi (kichik harfda). */
const EXACT_FIX: Record<string, string> = {
  xa: "ha", xaa: "haa",
  xm: "hmm", xmm: "hmm", xmmm: "hmm",
  xam: "ham", xal: "hal", xali: "hali", xaligi: "haligi", xalitdan: "hali",
  xar: "har", xaq: "haq", xaqqi: "haqqi", xatto: "hatto", xech: "hech",
  baxo: "baho", baxosi: "bahosi", xop: "xo'p",
  // teskari: h emas, x bo'lishi kerak
  hayr: "xayr", hato: "xato", holos: "xolos",
};

/**
 * So'z boshi mosligi: so'z shu o'zak bilan boshlansa, o'zak almashtiriladi
 * (qo'shimchalar saqlanadi: "xozirgi" → "hozirgi", "raxmatlar" → "rahmatlar").
 * Har bir o'zak to'g'ri yozilgan boshqa so'zga mos kelmasligi tekshirilgan.
 */
const PREFIX_FIX: Array<[string, string]> = [
  ["xozir", "hozir"], ["xamma", "hamma"], ["xamda", "hamda"],
  ["xamisha", "hamisha"], ["xamkor", "hamkor"], ["xamkasb", "hamkasb"],
  ["xamyon", "hamyon"], ["xamroh", "hamroh"], ["xech", "hech"],
  ["raxmat", "rahmat"], ["raxbar", "rahbar"], ["xisob", "hisob"],
  ["xafta", "hafta"], ["xaqiqat", "haqiqat"], ["xaqida", "haqida"],
  ["xujjat", "hujjat"], ["xurmat", "hurmat"], ["xolat", "holat"],
  ["xarakat", "harakat"], ["xayron", "hayron"], ["xudud", "hudud"],
  ["xuquq", "huquq"], ["xayot", "hayot"], ["xazil", "hazil"],
  ["xaydovchi", "haydovchi"], ["xovli", "hovli"], ["xunar", "hunar"],
  ["ximoya", "himoya"], ["xikoya", "hikoya"], ["xalol", "halol"],
  ["maxsulot", "mahsulot"], ["soxa", "soha"], ["shaxar", "shahar"],
  ["mexmon", "mehmon"], ["maslaxat", "maslahat"], ["muxim", "muhim"],
  ["baxola", "bahola"], ["baxor", "bahor"], ["taxlil", "tahlil"],
  ["saxifa", "sahifa"], ["qaxva", "qahva"], ["extiyoj", "ehtiyoj"],
  ["extimol", "ehtimol"], ["extiyot", "ehtiyot"], ["axvol", "ahvol"],
  ["nixoyat", "nihoyat"], ["mexnat", "mehnat"], ["maxalla", "mahalla"],
  ["maxalliy", "mahalliy"],
  // teskari: h → x
  ["hohla", "xohla"], ["hohish", "xohish"], ["harajat", "xarajat"],
  ["hatolik", "xatolik"], ["habar", "xabar"], ["hizmat", "xizmat"],
  ["harid", "xarid"], ["hullas", "xullas"], ["huddi", "xuddi"],
  ["hursand", "xursand"], ["havf", "xavf"], ["hotin", "xotin"],
  ["tahmin", "taxmin"],
];

function matchCase(source: string, fixed: string): string {
  if (source === source.toUpperCase() && /\p{Lu}/u.test(source) && source.length > 1) {
    return fixed.toUpperCase();
  }
  if (/^\p{Lu}/u.test(source)) return fixed[0].toUpperCase() + fixed.slice(1);
  return fixed;
}

/** Bitta so'zning h/x imlosini tuzatadi (apostroflar allaqachon "'" bo'lishi kerak). */
export function fixUzbekWord(word: string): string {
  const lower = word.toLowerCase();
  const exact = EXACT_FIX[lower];
  if (exact !== undefined) return matchCase(word, exact);
  for (const [wrong, right] of PREFIX_FIX) {
    if (lower.startsWith(wrong) && wrong !== right) {
      return matchCase(word, right + lower.slice(wrong.length));
    }
  }
  return word;
}

/**
 * To'liq tozalash: kirill → lotin, apostrof, h/x. Matnning qolgan qismi
 * (tinish belgilari, raqamlar, bo'shliqlar) o'zgarmaydi.
 */
export function normalizeUzbek(text: string): string {
  const latin = normalizeApostrophes(cyrillicToLatin(text));
  return latin.replace(WORD_RE, fixUzbekWord);
}

/**
 * Oqim (stream) uchun holatli normalizator: bo'lak chegarasida kesilgan
 * so'zni ("xo" + "zir") keyingi bo'lakkacha ushlab turadi. Latency: faqat
 * oxirgi to'liq bo'lmagan so'z kechikadi (bir necha ms).
 */
export function createUzbekStreamNormalizer(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let pending = "";
  const tail = new RegExp(`[\\p{L}\\u0400-\\u04FF${APOS_CLASS}]+$`, "u");
  return {
    push(chunk: string): string {
      const text = pending + chunk;
      const m = text.match(tail);
      if (m && m.index !== undefined) {
        pending = text.slice(m.index);
        return normalizeUzbek(text.slice(0, m.index));
      }
      pending = "";
      return normalizeUzbek(text);
    },
    flush(): string {
      const out = normalizeUzbek(pending);
      pending = "";
      return out;
    },
  };
}

// ---------------------------------------------------------------------------
// TTS uchun: raqamlarni so'z bilan o'qish
// ---------------------------------------------------------------------------

const ONES = ["", "bir", "ikki", "uch", "to'rt", "besh", "olti", "yetti", "sakkiz", "to'qqiz"];
const TENS = ["", "o'n", "yigirma", "o'ttiz", "qirq", "ellik", "oltmish", "yetmish", "sakson", "to'qson"];
const SCALES: Array<[number, string]> = [
  [1_000_000_000_000, "trillion"],
  [1_000_000_000, "milliard"],
  [1_000_000, "million"],
  [1_000, "ming"],
];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h > 0) parts.push(h === 1 ? "yuz" : `${ONES[h]} yuz`);
  const t = Math.floor(rest / 10);
  const o = rest % 10;
  if (t > 0) parts.push(TENS[t]);
  if (o > 0) parts.push(ONES[o]);
  return parts.join(" ");
}

/** Butun sonni o'zbekcha so'zga aylantiradi: 2500000 → "ikki million besh yuz ming". */
export function numberToUzbekWords(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (n === 0) return "nol";
  if (n < 0) return `minus ${numberToUzbekWords(-n)}`;
  n = Math.floor(n);
  const parts: string[] = [];
  let rest = n;
  for (const [value, name] of SCALES) {
    if (rest >= value) {
      const count = Math.floor(rest / value);
      rest %= value;
      // "ming" oldidan "bir" aytilmaydi (og'zaki: "ming besh yuz"), boshqalarda aytiladi.
      parts.push(count === 1 && name === "ming" ? name : `${numberToUzbekWords(count)} ${name}`);
    }
  }
  if (rest > 0) parts.push(below1000(rest));
  return parts.join(" ");
}

/**
 * TTS kirishini tayyorlaydi: imlo tuzatish + raqamlar so'z bilan
 * ("1 500 000 so'm" → "bir million besh yuz ming so'm", "20%" → "yigirma foiz",
 * "2,5 mln" → "ikki yarim million"). Ekranda ko'rsatiladigan matnga tegmaydi.
 */
export function prepareForTts(text: string): string {
  let t = normalizeUzbek(text);
  // "2,5 mln" / "1.5 mlrd" — og'zaki "ikki yarim million".
  t = t.replace(/(\d+)[.,]5\s*(mln|million|mlrd|milliard|ming)\b/gi, (_, a: string, unit: string) => {
    const u = unit.toLowerCase();
    const word = u.startsWith("mlrd") || u.startsWith("milliard") ? "milliard" : u === "ming" ? "ming" : "million";
    return `${numberToUzbekWords(Number(a))} yarim ${word}`;
  });
  t = t.replace(/\b(\d+)\s*mln\b/gi, (_, a: string) => `${numberToUzbekWords(Number(a))} million`);
  t = t.replace(/\b(\d+)\s*mlrd\b/gi, (_, a: string) => `${numberToUzbekWords(Number(a))} milliard`);
  // Minglik ajratgichli sonlar: "1 500 000", "1,500,000", "1.500.000".
  t = t.replace(/\b\d{1,3}(?:[ \u00A0.,]\d{3})+\b/g, (m) => numberToUzbekWords(Number(m.replace(/[ \u00A0.,]/g, ""))));
  // Foiz.
  t = t.replace(/(\d+)\s*%/g, (_, a: string) => `${numberToUzbekWords(Number(a))} foiz`);
  // Qolgan butun sonlar.
  t = t.replace(/\b\d+\b/g, (m) => numberToUzbekWords(Number(m)));
  t = t.replace(/\$/g, " dollar").replace(/\s{2,}/g, " ");
  return t.trim();
}
