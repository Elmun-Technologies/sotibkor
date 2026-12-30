#!/usr/bin/env node
/**
 * Jonli STT proksisi: brauzer ⇄ (shu jarayon) ⇄ Aisha realtime STT (WebSocket).
 *
 * Nega alohida jarayon: Next.js route'lari WebSocket upgrade qilmaydi, Aisha esa
 * kalitni URL'da (?token=) talab qiladi — brauzerga berib bo'lmaydi.
 *
 * Oqim: brauzer /api/stt/realtime-token dan qisqa token oladi (Supabase sessiya +
 * faol mashq tekshiriladi) → ws://<host>:<REALTIME_PORT>/ws/stt?t=<token> ga ulanadi →
 * proksi tokenni tekshiradi (HMAC, muddat, bir martalik) → Aisha'ga ulanadi →
 * PCM 16 kHz audio va {"event":"end"} yuqoriga, transkript JSON pastga uzatiladi.
 *
 * Aisha kaliti: admin panelda kiritilgan bo'lsa bazadan (app_secrets, shifrlangan —
 * src/lib/settings/crypto.ts bilan bir xil format), bo'lmasa AISHA_API_KEY env.
 * Imzo siri: REALTIME_STT_SECRET yoki SETTINGS_ENCRYPTION_KEY'dan olingan (Next ham shunday).
 *
 * Env: SETTINGS_ENCRYPTION_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY,
 * REALTIME_STT_SECRET (ixtiyoriy, >=32 belgi), AISHA_API_KEY (zaxira), REALTIME_PORT (3001),
 * AISHA_REALTIME_URL (wss://back.aisha.group/api/v1/stt/realtime),
 * REALTIME_MAX_SECONDS (900), REALTIME_MAX_CONNECTIONS (200), REALTIME_ALLOWED_ORIGINS.
 */

import http from "node:http";
import { createDecipheriv, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.REALTIME_PORT || 3001);
const MASTER = (process.env.SETTINGS_ENCRYPTION_KEY || "").trim();
const SECRET = resolveSecret(process.env.REALTIME_STT_SECRET, MASTER);
const UPSTREAM = process.env.AISHA_REALTIME_URL || "wss://back.aisha.group/api/v1/stt/realtime";
const MAX_SECONDS = Number(process.env.REALTIME_MAX_SECONDS || 900);
const MAX_CONNECTIONS = Number(process.env.REALTIME_MAX_CONNECTIONS || 200);
const MAX_FRAME = 64 * 1024;
const PER_USER = 2;
const ORIGINS = new Set(
  (process.env.REALTIME_ALLOWED_ORIGINS || process.env.NEXT_PUBLIC_SITE_URL || "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean),
);

const SETTINGS_SALT = "sotibkor-settings-v1";

function deriveKey(master, purpose) {
  return Buffer.from(hkdfSync("sha256", master, SETTINGS_SALT, purpose, 32));
}

/** realtimeSecret() (src/lib/settings/runtime.ts) bilan bir xil. */
export function resolveSecret(explicit, master) {
  if (explicit && explicit.length >= 32) return explicit;
  if (master && master.length >= 32) return deriveKey(master, "realtime-stt").toString("hex");
  return "";
}

/** decryptSecret() (src/lib/settings/crypto.ts) bilan bir xil format: v1.<iv>.<ct>.<tag>. */
export function decryptSecret(name, payload, master) {
  try {
    const [version, ivB64, ctB64, tagB64] = String(payload).split(".");
    if (version !== "v1" || !ivB64 || !ctB64 || !tagB64) return null;
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const d = createDecipheriv("aes-256-gcm", deriveKey(master, "secrets"), iv);
    d.setAAD(Buffer.from(name, "utf8"));
    d.setAuthTag(tag);
    return Buffer.concat([d.update(Buffer.from(ctB64, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Aisha kaliti manbasi: bazadan (Supabase REST, service key) o'qiydi va 60 soniya
 * keshlaydi; bazada bo'lmasa yoki o'qib bo'lmasa env zaxirasi.
 */
export function createKeySource({ supabaseUrl, serviceKey, master, envKey, fetchImpl = fetch, ttlMs = 60_000 }) {
  let cached = null;
  let at = 0;
  return async function getKey() {
    if (cached !== null && Date.now() - at < ttlMs) return cached || envKey || "";
    let value = "";
    if (supabaseUrl && serviceKey && master && master.length >= 32) {
      try {
        const res = await fetchImpl(
          `${supabaseUrl.replace(/\/$/, "")}/rest/v1/app_secrets?name=eq.aisha_api_key&select=ciphertext`,
          { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
        );
        if (res.ok) {
          const rows = await res.json();
          const ct = Array.isArray(rows) && rows[0] && rows[0].ciphertext;
          if (ct) value = decryptSecret("aisha_api_key", ct, master) || "";
        }
      } catch (err) {
        console.error("[stt-proxy] kalitni bazadan o'qib bo'lmadi:", err instanceof Error ? err.message : err);
      }
    }
    cached = value;
    at = Date.now();
    return value || envKey || "";
  };
}

export function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof c.u !== "string" || typeof c.s !== "string" || typeof c.n !== "string") return null;
    if (typeof c.e !== "number" || c.e < Math.floor(now / 1000)) return null;
    return c;
  } catch {
    return null;
  }
}

/** Faqat kerakli maydonlarni brauzerga uzatadi. */
export function filterUpstreamMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!msg || typeof msg !== "object") return null;
  if (msg.type === "transcription") {
    return {
      type: "transcription",
      text: typeof msg.text === "string" ? msg.text.slice(0, 2000) : "",
      partial: msg.partial === true,
      segment_event: typeof msg.segment_event === "string" ? msg.segment_event.slice(0, 20) : null,
    };
  }
  if (msg.type === "session_started") {
    return { type: "session_started", allowed_audio_seconds: Number(msg.allowed_audio_seconds) || null };
  }
  if (msg.type === "error") {
    return { type: "error", code: typeof msg.code === "string" ? msg.code.slice(0, 60) : "upstream_error" };
  }
  return null;
}

function start() {
  if (SECRET.length < 32) {
    console.log("[stt-proxy] SETTINGS_ENCRYPTION_KEY (yoki REALTIME_STT_SECRET) yo'q — jonli STT o'chiq.");
    return;
  }
  const getKey = createKeySource({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    serviceKey: process.env.SUPABASE_SERVICE_KEY || "",
    master: MASTER,
    envKey: process.env.AISHA_API_KEY || "",
  });
  const usedNonces = new Map(); // nonce -> exp
  const perUser = new Map();
  let open = 0;

  const server = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, open }));
      return;
    }
    res.writeHead(404).end();
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost");
    const origin = (req.headers.origin || "").replace(/\/$/, "");
    const reject = (code) => {
      socket.write(`HTTP/1.1 ${code} Rejected\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    if (url.pathname !== "/ws/stt") return reject(404);
    if (ORIGINS.size && !ORIGINS.has(origin)) return reject(403);
    const claims = verifyToken(url.searchParams.get("t") || "", SECRET);
    if (!claims || usedNonces.has(claims.n)) return reject(401);
    if (open >= MAX_CONNECTIONS || (perUser.get(claims.u) || 0) >= PER_USER) return reject(429);
    usedNonces.set(claims.n, claims.e);
    wss.handleUpgrade(req, socket, head, (client) => wss.emit("connection", client, claims));
  });

  setInterval(() => {
    const now = Math.floor(Date.now() / 1000);
    for (const [n, e] of usedNonces) if (e < now) usedNonces.delete(n);
  }, 60_000).unref();

  wss.on("connection", async (client, claims) => {
    open += 1;
    perUser.set(claims.u, (perUser.get(claims.u) || 0) + 1);
    const pending = [];
    let closed = false;
    // Kalit kutilayotganda kelgan audio ham navbatga tushadi (pastdagi handler).
    let upstream = { readyState: WebSocket.CONNECTING, send() {}, close() {} };
    const timer = setTimeout(() => shutdown(1000, "max_duration"), MAX_SECONDS * 1000);

    function shutdown(code, reason) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      open -= 1;
      const left = (perUser.get(claims.u) || 1) - 1;
      if (left > 0) perUser.set(claims.u, left);
      else perUser.delete(claims.u);
      try {
        client.close(code, reason);
      } catch {}
      try {
        upstream.close();
      } catch {}
    }

    client.on("message", (data, isBinary) => {
      // Matn sifatida faqat {"event":"end"} o'tadi; qolgan hammasi audio (binary).
      if (!isBinary) {
        if (String(data).trim() !== '{"event":"end"}') return;
      }
      if (upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary: isBinary });
      else if (upstream.readyState === WebSocket.CONNECTING && pending.length < 50) pending.push({ data, binary: isBinary });
    });
    client.on("close", () => shutdown(1000, "client_closed"));
    client.on("error", () => shutdown(1011, "client_error"));

    const key = await getKey();
    if (closed) return;
    if (!key) {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "error", code: "not_configured" }));
      shutdown(1011, "not_configured");
      return;
    }
    upstream = new WebSocket(`${UPSTREAM}?format=pcm&token=${encodeURIComponent(key)}`);

    upstream.on("open", () => {
      for (const m of pending.splice(0)) upstream.send(m.data, { binary: m.binary });
    });
    upstream.on("message", (data) => {
      const out = filterUpstreamMessage(data);
      if (out && client.readyState === WebSocket.OPEN) client.send(JSON.stringify(out));
    });
    upstream.on("close", () => shutdown(1000, "upstream_closed"));
    upstream.on("error", (err) => {
      console.error("[stt-proxy] upstream xato:", err.message);
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "error", code: "upstream_unavailable" }));
      shutdown(1011, "upstream_error");
    });
  });

  server.listen(PORT, "0.0.0.0", () => console.log(`[stt-proxy] :${PORT}/ws/stt tayyor`));
}

if (import.meta.url === `file://${process.argv[1]}`) start();
