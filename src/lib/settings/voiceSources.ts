/** Solishtirish jadvali manbalari (admin → Sozlamalar). Matnlar i18n'da (admin.settings.compare). */
export const VOICE_COMPARE_SOURCES: Record<string, string[]> = {
  aisha: ["https://aisha.group/llms-api.txt", "https://aisha.group/en/pricing"],
  voicelab: [
    "https://docs.voicelab.uz/api/tts",
    "https://docs.voicelab.uz/api/stt",
    "https://docs.voicelab.uz/api/realtime-stt",
    "https://www.voiceaispace.com/tool/voicelab",
  ],
  elevenlabs: [
    "https://elevenlabs.io/docs/overview/models",
    "https://elevenlabs.io/docs/overview/capabilities/speech-to-text",
    "https://elevenlabs.io/pricing/api",
  ],
  azure: [
    "https://learn.microsoft.com/azure/ai-services/speech-service/language-support",
    "https://techcommunity.microsoft.com/t5/azure-ai/azure-speech-s-neural-tts-empowers-organizations-to-serve-users/ba-p/2920882",
  ],
  yandex: [
    "https://aistudio.yandex.ru/docs/en/speechkit/tts/voices.html",
    "https://yandex.cloud/ru-kz/blog/posts/2023/06/speechkit-uzbek-language",
  ],
};
