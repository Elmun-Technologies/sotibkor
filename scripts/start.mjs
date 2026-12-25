#!/usr/bin/env node
/**
 * Production ishga tushirish: Next.js (server.js) + jonli STT proksisi
 * (realtime/stt-proxy.mjs) bitta konteynerda. Biri to'xtasa ikkinchisi ham
 * to'xtaydi — Docker/Dokploy konteynerni qayta ishga tushiradi.
 */

import { spawn } from "node:child_process";

const procs = [
  spawn(process.execPath, ["server.js"], { stdio: "inherit" }),
  spawn(process.execPath, ["realtime/stt-proxy.mjs"], { stdio: "inherit" }),
];

let exiting = false;
function stopAll(code) {
  if (exiting) return;
  exiting = true;
  for (const p of procs) if (!p.killed) p.kill("SIGTERM");
  setTimeout(() => process.exit(code), 3000).unref();
}

// Proksi kalitsiz bo'lsa o'zi chiqadi (0) — bu Next'ni to'xtatmasligi kerak.
procs[0].on("exit", (code) => stopAll(code ?? 1));
procs[1].on("exit", (code) => {
  if (code !== 0) stopAll(code ?? 1);
});
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => stopAll(0));
