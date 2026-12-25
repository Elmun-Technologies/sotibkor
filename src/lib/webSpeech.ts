/**
 * Brauzer ovozi (Web Speech) zaxirasi uchun ovoz tanlash.
 *
 * Ko'p brauzer/OS'da "uz-UZ" ovozi yo'q — u holda brauzer lotin matnni ingliz
 * yoki rus ovozida o'qiydi ("sh" → "s-h", "x" → "ks") va mijoz robotdek
 * eshitiladi. O'zbek ovozi bo'lmasa turk ovozini olamiz: fonetikasi eng yaqin.
 * Turk ovozi uchun matnni turk imlosiga moslaymiz (sh→ş, ch→ç, g'→ğ, q→k).
 */

import { prepareForTts } from "./uzText";

export interface WebVoicePick {
  voice: SpeechSynthesisVoice | null;
  lang: string;
  /** Tanlangan ovoz o'qishi uchun tayyorlangan matn. */
  adapt: (text: string) => string;
}

function toTurkishSpelling(text: string): string {
  return text
    .replace(/sh/g, "ş").replace(/Sh/g, "Ş").replace(/SH/g, "Ş")
    .replace(/ch/g, "ç").replace(/Ch/g, "Ç").replace(/CH/g, "Ç")
    .replace(/g'/g, "ğ").replace(/G'/g, "Ğ")
    .replace(/o'/g, "o").replace(/O'/g, "O")
    .replace(/q/g, "k").replace(/Q/g, "K")
    // Turk tilida [x] yo'q — eng yaqini h; "ks" deb o'qilishidan yaxshiroq.
    .replace(/x/g, "h").replace(/X/g, "H")
    .replace(/j/g, "c").replace(/J/g, "C")
    .replace(/'/g, "");
}

export function pickWebVoice(voices: SpeechSynthesisVoice[]): WebVoicePick {
  const by = (prefix: string) =>
    voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith(prefix)) ?? null;
  const uz = by("uz");
  if (uz) return { voice: uz, lang: uz.lang, adapt: prepareForTts };
  const tr = by("tr");
  if (tr) return { voice: tr, lang: tr.lang, adapt: (t) => toTurkishSpelling(prepareForTts(t)) };
  return { voice: null, lang: "uz-UZ", adapt: prepareForTts };
}
