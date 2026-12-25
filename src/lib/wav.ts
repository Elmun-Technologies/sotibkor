/**
 * Brauzerda yozilgan audio'ni 16 kHz mono WAV (PCM16) ga o'giradi.
 *
 * Nega: Aisha sinxron STT (v1) faqat mp3/wav/ogg/m4a qabul qiladi, Chrome esa
 * faqat audio/webm yozadi. WAV — har qanday STT tushunadigan format; 16 kHz mono
 * nutq uchun yetarli va faylni kichik qiladi (10 s ≈ 320 KB).
 */

/** Float32 namunalarni PCM16 WAV baytlariga yozadi (sof funksiya — test qilinadi). */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // fmt bo'lagi uzunligi
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bayt/soniya
  view.setUint16(32, 2, true); // blok
  view.setUint16(34, 16, true); // bit
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

/** Faqat webm (Chrome/Edge) o'giriladi; mp4/ogg Aisha'ga o'zicha mos. */
export function needsWav(mime: string): boolean {
  return mime.toLowerCase().includes("webm");
}

/**
 * Blob'ni 16 kHz mono WAV'ga o'giradi. Dekodlash ishlamasa (eski brauzer) —
 * asl blob qaytadi, server baribir urinib ko'radi.
 */
export async function toWav16k(blob: Blob): Promise<Blob> {
  try {
    const raw = await blob.arrayBuffer();
    const Ctx =
      window.OfflineAudioContext ??
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!Ctx) return blob;
    // decodeAudioData uchun vaqtinchalik kontekst (namuna chastotasi muhim emas).
    const decoded = await new Ctx(1, 1, 16000).decodeAudioData(raw);
    const length = Math.max(1, Math.ceil(decoded.duration * 16000));
    const offline = new Ctx(1, length, 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded; // ko'p kanal → mono, chastota → 16k o'zi aralashtiriladi
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return new Blob([encodeWav(rendered.getChannelData(0), 16000)], { type: "audio/wav" });
  } catch {
    return blob;
  }
}
