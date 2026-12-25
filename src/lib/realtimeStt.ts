"use client";

/**
 * Jonli nutqni matnga o'girish (Aisha realtime STT, o'z proksimiz orqali).
 * Mikrofon → AudioWorklet (16 kHz PCM) → WebSocket. Server qisman (partial) va
 * yakuniy (segment tugadi) matn qaytaradi. Yakuniy matn kelmasa, sukutdan keyin
 * oxirgi qisman matn yakuniy deb olinadi (zaxira endpointing).
 */

import { normalizeUzbek } from "./uzText";

export interface RealtimeHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onSpeechStart?: () => void;
  onError: (code: string) => void;
  onClose?: () => void;
}

export interface RealtimeSession {
  stop: () => void;
  /** Persona gapirayotganda audio yuborishni vaqtincha to'xtatish (echo va pul tejash). */
  setMuted: (muted: boolean) => void;
}

const SILENCE_MS = 900;
const SPEECH_RMS = 0.02;

export function realtimeSttAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    !!process.env.NEXT_PUBLIC_REALTIME_STT_URL &&
    "AudioWorkletNode" in window &&
    "WebSocket" in window
  );
}

export async function startRealtimeStt(sessionId: string, h: RealtimeHandlers): Promise<RealtimeSession> {
  const res = await fetch("/api/stt/realtime-token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId }),
  });
  if (!res.ok) throw new Error(`token_${res.status}`);
  const { url, token } = (await res.json()) as { url: string; token: string };

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule("/worklets/pcm16-worklet.js");
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm16-worklet");
  source.connect(node);

  const ws = new WebSocket(`${url}?t=${encodeURIComponent(token)}`);
  ws.binaryType = "arraybuffer";

  let muted = false;
  // Ovoz o'chiq paytdagi oxirgi ~300 ms (gapning boshi yo'qolmasin).
  const preroll: ArrayBuffer[] = [];
  let lastPartial = "";
  let speaking = false;
  let lastVoiceAt = 0;
  let stopped = false;

  const finalize = (raw: string) => {
    const text = normalizeUzbek(raw.trim());
    lastPartial = "";
    if (text) h.onFinal(text);
  };

  node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
    const now = performance.now();
    if (e.data.rms > SPEECH_RMS) {
      if (!speaking) h.onSpeechStart?.();
      speaking = true;
      lastVoiceAt = now;
    } else if (speaking && now - lastVoiceAt > SILENCE_MS) {
      speaking = false;
      // Server segmentni yopmagan bo'lsa — zaxira: oxirgi qisman matn.
      const pending = lastPartial;
      setTimeout(() => {
        if (!stopped && pending && lastPartial === pending) finalize(pending);
      }, 600);
    }
    if (muted) {
      preroll.push(e.data.pcm);
      if (preroll.length > 3) preroll.shift();
      return;
    }
    if (ws.readyState === WebSocket.OPEN) {
      for (const chunk of preroll.splice(0)) ws.send(chunk);
      ws.send(e.data.pcm);
    }
  };

  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(String(e.data)) as { type: string; text?: string; partial?: boolean; segment_event?: string | null; code?: string };
      if (msg.type === "transcription" && typeof msg.text === "string") {
        if (msg.partial) {
          lastPartial = msg.text;
          h.onPartial(normalizeUzbek(msg.text));
        } else {
          finalize(msg.text);
        }
      } else if (msg.type === "error") {
        h.onError(msg.code ?? "upstream_error");
      }
    } catch {
      /* noma'lum xabar */
    }
  };
  ws.onerror = () => h.onError("connection_failed");
  ws.onclose = () => {
    if (!stopped) h.onClose?.();
    cleanup();
  };

  function cleanup() {
    stopped = true;
    node.port.onmessage = null;
    try {
      source.disconnect();
      node.disconnect();
    } catch {
      /* e'tiborsiz */
    }
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send('{"event":"end"}');
        ws.close(1000);
      } catch {
        /* e'tiborsiz */
      }
      cleanup();
    },
    setMuted: (m) => {
      muted = m;
    },
  };
}
