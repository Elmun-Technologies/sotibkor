/**
 * MediaRecorder formatini tanlash va fayl kengaytmasi.
 *
 * Brauzerlar turli format yozadi: Chrome — audio/webm, Safari — audio/mp4,
 * Firefox — audio/ogg. Blob'ni doim "audio/webm" deb belgilash Safari/Firefox'da
 * STT'ni buzardi — shuning uchun haqiqiy turini olamiz.
 */

const PREFERRED = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
];

/** Brauzer qo'llaydigan birinchi formatni qaytaradi; aniqlab bo'lmasa undefined (brauzer o'zi tanlaydi). */
export function pickRecorderMime(
  isSupported: (t: string) => boolean = (t) =>
    typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.isTypeSupported === "function" &&
    MediaRecorder.isTypeSupported(t),
): string | undefined {
  try {
    return PREFERRED.find((t) => isSupported(t));
  } catch {
    return undefined;
  }
}

/** Yozilgan audio'ning haqiqiy MIME turi: recorder → birinchi chunk → webm. */
export function recordedMime(
  recorderMime: string | undefined,
  firstChunkType: string | undefined,
): string {
  return recorderMime || firstChunkType || "audio/webm";
}

/** MIME turidan fayl kengaytmasi (STT multipart nomi uchun). */
export function audioExt(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("webm")) return "webm";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("wav")) return "wav";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  return "webm";
}

/** Bundan kichik yozuv amalda bo'sh (juda qisqa bosish) — STT'ga yubormaymiz. */
export const MIN_AUDIO_BYTES = 1200;
