/**
 * Persona oqimini ovozga yaroqli qiladi. Model ba'zan ko'rsatmaga qaramay
 * "*kuladi*", markdown, emoji yoki "Mijoz:" yorlig'ini yozadi — TTS ularni
 * so'zma-so'z o'qiydi va immersiya buziladi. Bu filtr oqim bo'laklari
 * chegarasida ham ishlaydi (holatli), latency qo'shmaydi: faqat javob boshida
 * yorliqni aniqlash uchun bir necha belgi ushlab turiladi.
 */

import { createUzbekStreamNormalizer } from "./uzText";

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
const MARKUP = /[`#_~>|]/g;
/** Javob boshidagi "Mijoz:", "MIJOZ —", "Client:" kabi yorliq. */
const LEAD_LABEL = /^\s*(?:\*\*)?(?:mijoz|klient|client|клиент|xaridor)(?:\*\*)?\s*[:—-]\s*/i;
/** Yorliqni aniqlash uchun javob boshida kutiladigan belgilar soni. */
const LEAD_WINDOW = 16;
/** Sahna izohining maksimal uzunligi ("*kuladi*", "[o'ylab]"). */
const MAX_STAGE = 40;

export function createPersonaCleaner(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let inStage = false; // *...* yoki [...] sahna izohi ichidamiz
  let stageCloser = "";
  // Yopilmagan yolg'iz "*" javobning qolganini yutib yubormasin: izoh odatda
  // qisqa, shundan uzun bo'lsa — bu izoh emas, matnni qaytaramiz.
  let stageBuf = "";
  let head = ""; // boshidagi yorliq tekshiruvi uchun bufer
  let headDone = false;

  const filterChars = (text: string): string => {
    let out = "";
    for (const ch of text) {
      if (inStage) {
        if (ch === stageCloser) {
          inStage = false;
          stageBuf = "";
        } else {
          stageBuf += ch;
          if (stageBuf.length > MAX_STAGE) {
            inStage = false;
            out += stageBuf;
            stageBuf = "";
          }
        }
        continue;
      }
      if (ch === "*") {
        inStage = true;
        stageCloser = "*";
        continue;
      }
      if (ch === "[") {
        inStage = true;
        stageCloser = "]";
        continue;
      }
      out += ch;
    }
    return out.replace(EMOJI, "").replace(MARKUP, "");
  };

  const push = (chunk: string): string => {
    if (headDone) return filterChars(chunk);
    head += chunk;
    if (head.length < LEAD_WINDOW) return "";
    headDone = true;
    const text = head.replace(LEAD_LABEL, "");
    head = "";
    return filterChars(text).replace(/^\s+/, "");
  };

  const flush = (): string => {
    if (headDone) {
      // Oqim yopilmagan izoh ichida tugadi — qisqa bo'lsa izoh, tashlaymiz.
      stageBuf = "";
      inStage = false;
      return "";
    }
    headDone = true;
    const text = head.replace(LEAD_LABEL, "");
    head = "";
    return filterChars(text).trim();
  };

  return { push, flush };
}

/**
 * Async generator o'rami: har bo'lakni tozalab beradi, bo'sh bo'laklarni tashlaydi.
 * Ikkinchi bosqich — o'zbek imlosi (h/x, apostrof, kirill): ekranda ham, ovozda
 * ham "xozir" emas "hozir" chiqadi.
 */
export async function* cleanPersonaStream(
  source: AsyncGenerator<string, void, unknown>,
): AsyncGenerator<string, void, unknown> {
  const cleaner = createPersonaCleaner();
  const uz = createUzbekStreamNormalizer();
  try {
    for await (const chunk of source) {
      const out = uz.push(cleaner.push(chunk));
      if (out) yield out;
    }
    const tail = uz.push(cleaner.flush()) + uz.flush();
    if (tail) yield tail;
  } finally {
    await source.return?.(undefined);
  }
}
