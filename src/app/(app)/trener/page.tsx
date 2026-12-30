"use client";

import { track } from "@/lib/analytics/client";
import { pickWebVoice } from "@/lib/webSpeech";
import { needsWav, toWav16k } from "@/lib/wav";
import { realtimeSttAvailable, startRealtimeStt, type RealtimeSession } from "@/lib/realtimeStt";
import { getScenario, type Scenario } from "@/lib/scenario";
import { syncScenarios } from "@/lib/scenarioSync";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { getMessages } from "@/i18n";
import { useAuthGate } from "@/lib/useAuthGate";
import { useVoiceActivity } from "@/lib/useVoiceActivity";
import {
  PERSONALAR,
  isPersonaKey,
  isRejimKey,
  isSohaKey,
  isTilRejimKey,
  personaForObjection,
  type PersonaKey,
  type SohaKey,
  type RejimKey,
  type TilRejimKey,
} from "@/lib/content";
import { vadConfig } from "@/lib/config";
import { SentenceStreamer } from "@/lib/sentence";
import {
  fetchWithTimeout,
  isTimeoutError,
  VOICE_TIMEOUTS,
} from "@/lib/fetchDeadline";
import {
  audioExt,
  MIN_AUDIO_BYTES,
  pickRecorderMime,
  recordedMime,
} from "@/lib/recorder";
import { uploadClip } from "@/lib/archiveClient";
import { markFirstSessionDone, markPlanDayDone } from "@/lib/progress";
import { recordChallengeScore } from "@/lib/challenge";
import { addSession, weakestBreakdown } from "@/lib/localSessions";
import { findLesson, isLessonPassed, recordLessonResult, unitOf } from "@/lib/curriculum";
import {
  OBJECTION_TYPES,
  interestScore,
  liveHint,
  type LiveHint,
  type ObjectionType,
} from "@/lib/coach";
import type { ScoreResult } from "@/lib/scoring";
import { getProfile } from "@/lib/auth";

type OwnProductPayload = { product: string; usp?: string; audience?: string };
import { PageShell, AppLoading } from "@/components/ui";
import { SetupPanel } from "@/components/trener";

// Faqat "setup" bosqichida ko'rinadigan sahifa uchun CallView/ResultView'ni
// ilk yuklamaga qo'shmaymiz — ovoz-aylana kodi (mikrofon/audio) va natija
// ekrani foydalanuvchi darrov kerak qilmaguncha alohida chunk'da kutadi.
const CallView = dynamic(
  () => import("@/components/trener/CallView").then((m) => m.CallView),
  { ssr: false, loading: () => <AppLoading /> },
);
const ResultView = dynamic(
  () => import("@/components/trener/ResultView").then((m) => m.ResultView),
  { ssr: false, loading: () => <AppLoading /> },
);
const MicCheck = dynamic(
  () => import("@/components/trener/MicCheck").then((m) => m.MicCheck),
  { ssr: false, loading: () => <AppLoading /> },
);

const t = getMessages();

type Turn = { role: "user" | "assistant"; content: string };

/** Persona javobi uchun LLM'ga yuboriladigan oxirgi replikalar soni (server limiti 60). */
const CHAT_CONTEXT_TURNS = 40;
/** Baholash/saqlash uchun maksimal replikalar (server va RPC limiti). */
const MAX_SCORED_TURNS = 60;
/** Ketma-ket shuncha Aisha TTS xatosidan keyin brauzer ovoziga butunlay o'tamiz. */
const TTS_FAILS_BEFORE_WEB = 2;
type Stage = "setup" | "miccheck" | "chat" | "result";
type Metrics = {
  /** Sotuvchi gapirib bo'lgach STT matni tayyor bo'lguncha (faqat ovoz kirishida). */
  stt: number | null;
  /** So'rov ketgandan LLM birinchi tokeniga qadar. */
  llmFirst: number | null;
  /** Birinchi gap tayyor bo'lgach birinchi tovushga qadar (TTS). */
  ttsFirst: number | null;
  /** To'liq aylana: sotuvchi gapirib bo'lgandan birinchi tovushgacha (TTFB). */
  total: number | null;
};

export default function TrenerPage() {
  const ready = useAuthGate(undefined, { requireOnboarded: false });
  const [stage, setStage] = useState<Stage>("setup");
  const [soha, setSoha] = useState<SohaKey>("mebel");
  const [persona, setPersona] = useState<PersonaKey>("qimmatchi");
  const [level, setLevel] = useState(2);
  const [rejim, setRejim] = useState<RejimKey>("qongiroq");
  const [tilRejimi, setTilRejimi] = useState<TilRejimKey>("sof_ozbek");
  // Profildagi o'z mahsuloti (onboarding). Bo'lsa — AI mijoz shu mahsulot
  // bo'yicha e'tiroz qiladi (sozlamada "Soha namunasi"ga qaytarish mumkin).
  const [ownProduct, setOwnProduct] = useState<OwnProductPayload | null>(null);
  const [useOwnProduct, setUseOwnProduct] = useState(false);
  useEffect(() => {
    const p = getProfile();
    if (p?.product?.trim()) {
      setOwnProduct({ product: p.product, usp: p.usp, audience: p.audience });
      setUseOwnProduct(true);
    }
  }, []);
  const activeOwnProduct = useOwnProduct ? ownProduct : null;
  // O'zi sozlagan ssenariy (/ssenariy → /trener?ssenariy=id): istalgan soha,
  // mahsulot, mijoz va e'tirozlar. Bo'lsa — o'z mahsuloti va soha namunasi o'rniga.
  const [scenario, setScenario] = useState<Scenario | null>(null);
  // Ssenariy presetidan kelgan mijoz ismi/lavozimi (masalan /qongiroq'dan) —
  // bo'lmasa persona standart ismiga (defaultName) tushamiz.
  const [clientName, setClientName] = useState<string | null>(null);
  const [clientLavozim, setClientLavozim] = useState<string | null>(null);
  // "Shu e'tirozni mashq qilish" havolalaridan (?focus=narx) — persona shu
  // e'tirozni asosiy to'siq qiladi (avval parametr e'tiborsiz qolardi).
  const [focus, setFocus] = useState<ObjectionType | null>(null);
  // Dars sahifasidan kelgan bo'lsa (?lesson=id) — natija dars progressiga yoziladi.
  const lessonRef = useRef<string | null>(null);
  // Natija ekranida "Darsga qaytish" havolasi uchun (lessonRef reset'da tozalanadi).
  const [lessonId, setLessonId] = useState<string | null>(null);
  const callStartRef = useRef<number>(0);

  const [turns, setTurns] = useState<Turn[]>([]);
  const [streaming, setStreaming] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interest, setInterest] = useState<number | null>(null);
  const [coachHint, setCoachHint] = useState<LiveHint | null>(null);
  const [metrics, setMetrics] = useState<Metrics>({
    stt: null,
    llmFirst: null,
    ttsFirst: null,
    total: null,
  });
  // Zaxira (fallback) rejimi haqida qisqa signal — sekin ulanish/VPN'da nima
  // bo'lganini foydalanuvchiga ko'rsatadi (dialog jim qolmaydi).
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [sttHint, setSttHint] = useState<string | null>(null);
  const [score, setScore] = useState<ScoreResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [trialExhausted, setTrialExhausted] = useState(false);
  const [recommendedPersona, setRecommendedPersona] =
    useState<PersonaKey | null>(null);

  // Ssenariy nomi bo'lmasa personaning standart ismiga tushamiz — shu bilan
  // AI doim jonli ism bilan tanishtiradi (CloseMe-solishtiruv #4).
  const effectiveClientName = clientName ?? PERSONALAR[persona].defaultName;

  const ttsModeRef = useRef<"probe" | "aisha" | "web">("probe");
  const ttsFailRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const micStartingRef = useRef(false);
  const chunksRef = useRef<Blob[]>([]);
  // Nutq "avlodi": har stopSpeaking() da oshadi. Eski drain/playSentence o'z
  // avlodi eskirganini ko'rib to'xtaydi (oldingi boolean cancelRef yangi
  // replika boshlanishi bilan qayta false bo'lib, eski javob ustma-ust o'ynardi).
  const genRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Stale closure'dan qochish: onstop/async kod eng so'nggi qiymatlarni o'qiydi.
  const turnsRef = useRef<Turn[]>([]);
  const busyRef = useRef(false);
  const inflightRef = useRef<Promise<void> | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  // Jonli suhbat (real vaqt STT): tugmasiz gaplashish.
  const liveRef = useRef<RealtimeSession | null>(null);
  const speakingRef = useRef(false);
  const [liveOn, setLiveOn] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [livePartial, setLivePartial] = useState("");
  const [liveAvailable, setLiveAvailable] = useState(false);
  const callEndedRef = useRef(false);
  const abandonedRef = useRef<string | null>(null);
  const personaTouchedRef = useRef(false);
  const commitTurns = useCallback((next: Turn[]) => {
    turnsRef.current = next;
    setTurns(next);
  }, []);

  // Arxiv (Batch C): audio klip yuklash uchun — ref orqali o'qiladi (playSentence/
  // toggleMic'ning stabil identity'siga sessionId'ni dep sifatida qo'shmaslik uchun).
  const sessionIdRef = useRef<string | null>(null);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  // Ikkala tomon uchun umumiy hisoblagich — arxivda klipler suhbat tartibida.
  const clipRef = useRef(0);
  // Haftalik challenge (10x-5): shu sessiya challenge bo'lsa, yakunda ball
  // lokal eng yaxshi challenge baliga yoziladi.
  const isChallengeRef = useRef(false);

  // Dars sahifasidan preset (/trener?soha=..&persona=..&level=..&rejim=..):
  // to'g'ri parametrlar bo'lsa sozlash tayyor va suhbat darrov boshlanadi.
  // Dars sahifasidan preset (/trener?soha=..&persona=..&level=..&rejim=..):
  // auth tasdiqlangach query'ni o'qib, to'g'ri bo'lsa suhbatni darrov boshlaydi.
  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams(window.location.search);
    const sid = p.get("ssenariy");
    if (sid && !getScenario(sid)) {
      // Boshqa qurilmada yaratilgan bo'lishi mumkin — serverdan olib, qayta ochamiz.
      void syncScenarios().then((list) => {
        if (list.some((s) => s.id === sid)) window.location.reload();
      });
    }
    if (sid) {
      const sc = getScenario(sid);
      if (sc) {
        setScenario(sc);
        setSoha(sc.soha);
        setPersona(sc.persona);
        personaTouchedRef.current = true;
      }
      // Dars yo'li (soha bo'yicha): darsning daraja/rejim/fokus presetini ham qo'llaymiz.
      const lessonParam = p.get("lesson");
      if (!sc || !lessonParam || !findLesson(lessonParam)) {
        return; // daraja va rejimni sotuvchi sozlash ekranida tanlaydi
      }
    }
    const qs = p.get("soha");
    const qp = p.get("persona");
    if (!qs || !qp || !isSohaKey(qs) || !isPersonaKey(qp)) return;
    // Ssenariy bo'lsa soha va mahsulot shu ssenariydan; mijoz xarakteri esa
    // darsning maqsadidan (masalan "bilag'on mijoz" darsi) — ko'nikma shu.
    if (!sid) setSoha(qs);
    setPersona(qp);
    const ql = Number(p.get("level"));
    if (Number.isFinite(ql) && ql >= 1 && ql <= 6) setLevel(Math.floor(ql));
    const qr = p.get("rejim");
    if (qr && isRejimKey(qr)) setRejim(qr);
    const qt = p.get("tilRejimi");
    if (qt && isTilRejimKey(qt)) setTilRejimi(qt);
    const qn = p.get("name");
    if (qn) setClientName(qn);
    const qlz = p.get("lavozim");
    if (qlz) setClientLavozim(qlz);
    const ql2 = p.get("lesson");
    lessonRef.current = ql2 && findLesson(ql2) ? ql2 : null;
    setLessonId(lessonRef.current);
    const qf = p.get("focus");
    setFocus(
      qf && (OBJECTION_TYPES as string[]).includes(qf)
        ? (qf as ObjectionType)
        : null,
    );
    isChallengeRef.current = p.get("challenge") === "1";
    setStage("miccheck");
  }, [ready]);

  // Spaced-repetition tavsiyasi (issue #9): oxirgi safar eng ko'p qiynagan
  // e'tiroz turiga mos personani oldindan tanlaymiz. Dars sahifasidan aniq
  // preset kelgan bo'lsa (?persona=...) — bunga tegmaymiz.
  useEffect(() => {
    if (!ready) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("persona") || sp.get("ssenariy")) return;
    fetch("/api/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { weakObjection?: ObjectionType | null } | null) => {
        if (!data) return;
        const rec = personaForObjection(data.weakObjection ?? null);
        if (rec) {
          setRecommendedPersona(rec);
          // Foydalanuvchi o'zi tanlab bo'lgan bo'lsa, kech kelgan javob uni bosmaydi.
          if (!personaTouchedRef.current) setPersona(rec);
        }
      })
      .catch(() => {});
  }, [ready]);

  /** Barge-in: mijoz gapirayotganda uni darrov to'xtatadi (realizm). */
  const stopSpeaking = useCallback(() => {
    genRef.current += 1;
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      /* e'tiborsiz */
    }
    if (audioRef.current) {
      audioRef.current.pause();
      // pause() "ended" hodisasini chaqirmaydi — playSentence ichidagi kutayotgan
      // Promise'ni shu bilan darrov yechamiz (aks holda barge-in'da doim osilib qoladi).
      audioRef.current.dispatchEvent(new Event("ended"));
      audioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  // To'liq barge-in (issue #7): mijoz gapirayotganda sotuvchi tugma bosmasdan
  // shunchaki gapirsa ham, ovoz faolligi (VAD) aniqlab persona nutqini darrov
  // to'xtatadi. Faqat "chat" bosqichida va persona haqiqatan gapirayotganda
  // (push-to-talk yozib olish bilan to'qnashmasin uchun) faollashadi.
  // VAD chegaralari env orqali kalibrlanadi (config.ts).
  const vad = vadConfig();
  useVoiceActivity({
    enabled: stage === "chat",
    listening: speaking && !recording,
    // Barge-in: ovozni to'xtatamiz va LLM oqimini ham uzamiz — transkriptda
    // faqat aytilib ulgurgan qism qoladi, OpenAI behuda generatsiya qilmaydi.
    onVoice: () => {
      chatAbortRef.current?.abort();
      stopSpeaking();
    },
    thresholdRms: vad.thresholdRms,
    sustainMs: vad.sustainMs,
  });

  /** Aisha TTS so'rovi (navbatdagi gapni oldindan yuklash uchun ham). */
  const requestTts = useCallback(
    (text: string): Promise<Response> =>
      fetchWithTimeout(
        "/api/tts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Server ovozni persona bo'yicha tanlaydi (admin → Sozlamalar → ovozlar).
          body: JSON.stringify({ text, persona }),
        },
        VOICE_TIMEOUTS.tts,
      ),
    [persona],
  );

  const playSentence = useCallback(
    async (
      text: string,
      gen: number,
      onStart: () => void,
      prefetched?: Promise<Response>,
    ): Promise<void> => {
      const stale = () => genRef.current !== gen;
      if (stale()) return;
      const noteTtsFailure = (note: string, transient: boolean) => {
        ttsFailRef.current += 1;
        // Bitta 429/oniy xato butun qo'ng'iroqni brauzer ovoziga o'tkazmasin.
        if (!transient && ttsFailRef.current >= TTS_FAILS_BEFORE_WEB) {
          ttsModeRef.current = "web";
        }
        setFallbackNote(note);
      };
      if (ttsModeRef.current !== "web") {
        try {
          const res = await (prefetched ?? requestTts(text));
          if (res.ok) {
            ttsModeRef.current = "aisha";
            ttsFailRef.current = 0;
            if (stale()) return;
            const buf = await res.arrayBuffer();
            // arrayBuffer() paytida barge-in bo'lgan bo'lishi mumkin.
            if (stale()) return;
            const mimeType = res.headers.get("Content-Type") || "audio/mpeg";
            // Arxiv (Batch C): mijoz ovozini fon rejimida saqlaymiz — kutmaymiz,
            // audio pleyer kritik yo'liga (STT→LLM→TTS) hech qanday ta'sir qilmaydi.
            if (sessionIdRef.current) {
              uploadClip(
                sessionIdRef.current,
                "mijoz",
                clipRef.current++,
                new Blob([buf], { type: mimeType }),
              );
            }
            const url = URL.createObjectURL(
              new Blob([buf], { type: mimeType }),
            );
            const audio = new Audio(url);
            audioRef.current = audio;
            const outcome = await new Promise<"done" | "blocked">((resolve) => {
              let settled = false;
              const done = (r: "done" | "blocked") => {
                if (settled) return;
                settled = true;
                URL.revokeObjectURL(url);
                resolve(r);
              };
              audio.onplay = onStart;
              audio.onended = () => done("done");
              audio.onerror = () => done("done");
              void audio.play().catch((err: unknown) =>
                // iOS/Safari autoplay'ni bloklasa — shu gapni brauzer ovozida aytamiz.
                done(
                  err instanceof Error && err.name === "NotAllowedError"
                    ? "blocked"
                    : "done",
                ),
              );
            });
            if (audioRef.current === audio) audioRef.current = null;
            if (outcome === "done") return;
          } else {
            // Aisha xato qaytardi (501/502/429) — shu gap brauzer ovozida.
            noteTtsFailure(t.trener.fallbackWeb, res.status === 429);
          }
        } catch (err) {
          // Deadline oshdi yoki tarmoq uzildi (sekin ulanish/VPN) — dialog
          // osilib qolmasligi uchun shu gapni brauzer ovozida aytamiz.
          noteTtsFailure(
            isTimeoutError(err) ? t.trener.fallbackSlow : t.trener.fallbackWeb,
            false,
          );
        }
      }
      if (
        !stale() &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        return await new Promise<void>((resolve) => {
          const pick = pickWebVoice(window.speechSynthesis.getVoices());
          const u = new SpeechSynthesisUtterance(pick.adapt(text));
          u.lang = pick.lang;
          if (pick.voice) u.voice = pick.voice;
          u.rate = 1.02;
          // Chrome ba'zan onend/onerror'ni umuman chaqirmaydi — drain abadiy
          // "gapiryapti" holatida qolmasligi uchun xavfsizlik taymeri.
          const safety = setTimeout(resolve, Math.max(4000, text.length * 120));
          const finish = () => {
            clearTimeout(safety);
            resolve();
          };
          u.onstart = onStart;
          u.onend = finish;
          u.onerror = finish;
          window.speechSynthesis.speak(u);
          // `onstart` ba'zi muhitlarda (ovozsiz/headless) ishlamaydi — TTFB
          // o'lchovi yo'qolmasligi uchun boshlanishni shu yerda ham belgilaymiz
          // (chaqiruvchi firstAudio==null bilan takrorlanishdan himoyalangan).
          onStart();
        });
      }
      onStart();
    },
    [requestTts],
  );

  const sendSeller = useCallback(
    async (text: string, loop?: { start: number; sttMs: number }) => {
      const clean = text.trim();
      if (!clean || callEndedRef.current) return;
      if (busyRef.current) {
        // Oldingi javob hali oqyapti — uni uzib, yakunlanishini kutamiz.
        // (Avval bu holatda yangi replika jimgina tashlab yuborilardi.)
        chatAbortRef.current?.abort();
        stopSpeaking();
        await inflightRef.current?.catch(() => {});
        if (callEndedRef.current) return;
      }
      stopSpeaking();
      const gen = genRef.current;
      busyRef.current = true;
      let settleInflight: () => void = () => {};
      inflightRef.current = new Promise<void>((r) => (settleInflight = r));
      setFallbackNote(null);

      const history: Turn[] = [
        ...turnsRef.current,
        { role: "user", content: clean },
      ];
      commitTurns(history);
      setInput("");
      setBusy(true);
      setStreaming("");
      // Qiziqishni sotuvchi replikasidan darrov yangilaymiz
      setInterest(interestScore(history));
      // Jonli murabbiy (10x-2): sof evristika, LLM chaqiruvi yo'q — ovoz
      // aylanasiga kechikish qo'shmaydi (CLAUDE.md §4).
      setCoachHint(liveHint(history));
      if (history.length >= MAX_SCORED_TURNS - 2) {
        setSttHint(t.trener.callTooLong);
      }

      const sendStart = performance.now();
      // TTFB'ni sotuvchi GAPIRIB BO'LGAN paytdan o'lchaymiz (ovoz kirishida
      // STT vaqti ham to'liq aylanaga kiradi). Matn kiritishda loop yo'q —
      // hisob so'rov ketgan paytdan boshlanadi.
      const loopStart = loop?.start ?? sendStart;
      const sttMs = loop?.sttMs ?? null;
      let firstToken: number | null = null;
      let firstSentenceReady: number | null = null;
      let firstAudio: number | null = null;

      const queue: string[] = [];
      let draining = false;
      const drain = async () => {
        if (draining) return;
        draining = true;
        setSpeaking(true);
        // Navbatdagi gap TTS'ini joriy gap o'ynayotganda oldindan so'raymiz —
        // gaplar orasidagi pauza (har biri to'liq TTS round-trip) yo'qoladi.
        let ahead: { text: string; res: Promise<Response> } | null = null;
        while (queue.length && genRef.current === gen) {
          const s = queue.shift()!;
          const pre = ahead && ahead.text === s ? ahead.res : undefined;
          ahead = null;
          if (queue.length && ttsModeRef.current === "aisha") {
            const res = requestTts(queue[0]);
            res.catch(() => {}); // ishlatilmasa ham unhandled rejection bo'lmasin
            ahead = { text: queue[0], res };
          }
          await playSentence(s, gen, () => {
            if (firstAudio == null) {
              firstAudio = performance.now();
              setMetrics({
                stt: sttMs != null ? Math.round(sttMs) : null,
                llmFirst:
                  firstToken != null
                    ? Math.round(firstToken - sendStart)
                    : null,
                ttsFirst:
                  firstSentenceReady != null
                    ? Math.round(firstAudio - firstSentenceReady)
                    : null,
                total: Math.round(firstAudio - loopStart),
              });
            }
          }, pre);
        }
        draining = false;
        // Eski avlod yangi replikaning "gapiryapti" holatini o'chirmasin.
        if (genRef.current === gen) setSpeaking(false);
      };

      // Watchdog: birinchi token VA keyingi bo'laklar orasidagi sukut uchun.
      // Oqim boshlangach osilib qolsa ham (avval faqat birinchi token
      // kuzatilardi) so'rov uziladi — UI abadiy "busy" bo'lib qolmaydi.
      const chatController = new AbortController();
      chatAbortRef.current = chatController;
      let timedOut = false;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const arm = (ms: number) => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          timedOut = true;
          chatController.abort();
        }, ms);
      };
      arm(VOICE_TIMEOUTS.llmFirstToken);

      let acc = "";
      try {
        setSttHint(null);
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            soha,
            persona,
            level,
            rejim,
            tilRejimi,
            mijozIsmi: effectiveClientName,
            fokus: focus ?? undefined,
            ownProduct: activeOwnProduct ?? undefined,
            scenario: scenario ?? undefined,
            lesson: lessonRef.current ?? undefined,
            // Server 60 replikadan uzunini rad etadi — persona uchun oxirgi
            // kontekst yetarli.
            history: history.slice(-CHAT_CONTEXT_TURNS),
          }),
          signal: chatController.signal,
        });
        if (!res.ok) throw new Error(`chat_failed_${res.status}`);
        const reader = res.body?.getReader();
        const dec = new TextDecoder();
        const sp = new SentenceStreamer({ earlyFirst: true });
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            arm(VOICE_TIMEOUTS.llmIdle);
            const chunk = dec.decode(value, { stream: true });
            if (firstToken == null) firstToken = performance.now();
            acc += chunk;
            setStreaming(acc);
            for (const sentence of sp.push(chunk)) {
              if (firstSentenceReady == null)
                firstSentenceReady = performance.now();
              queue.push(sentence);
              void drain();
            }
          }
        }
        for (const sentence of sp.flush()) {
          if (firstSentenceReady == null)
            firstSentenceReady = performance.now();
          queue.push(sentence);
          void drain();
        }
        // Tarmoq xatosisiz, lekin javob bo'sh kelsa ham foydalanuvchiga
        // tushunarli signal beramiz (masalan stream boshlanib, darrov uzilsa).
        if (!acc.trim()) setSttHint(t.trener.chatError);
      } catch {
        // Watchdog uzgan (osilish) yoki tarmoq xatosi — signal beramiz.
        // Foydalanuvchi o'zi to'xtatgan bo'lsa (yangi replika, sahifadan
        // chiqish) — jim.
        if (timedOut || !chatController.signal.aborted) {
          setSttHint(t.trener.chatError);
        }
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
        if (chatAbortRef.current === chatController)
          chatAbortRef.current = null;
        const reply = acc.trim();
        // Xato bo'lganda soxta "..." mijoz replikasini qo'shmaymiz — u
        // LLM kontekstiga, baholashga va arxivga tushib qolardi.
        if (reply && !callEndedRef.current) {
          commitTurns([...history, { role: "assistant", content: reply }]);
        }
        setStreaming("");
        busyRef.current = false;
        setBusy(false);
        settleInflight();
      }
    },
    [
      activeOwnProduct,
      scenario,
      soha,
      persona,
      level,
      rejim,
      tilRejimi,
      effectiveClientName,
      focus,
      playSentence,
      requestTts,
      stopSpeaking,
      commitTurns,
    ],
  );

  // onstop (MediaRecorder) yozib olish boshlangan paytdagi closure'ni ushlaydi —
  // doim eng so'nggi sendSeller chaqirilishi uchun ref orqali.
  const sendSellerRef = useRef(sendSeller);
  useEffect(() => {
    sendSellerRef.current = sendSeller;
  }, [sendSeller]);

  const toggleMic = useCallback(async () => {
    const active = recorderRef.current;
    if (active && active.state === "recording") {
      active.stop();
      return;
    }
    // Tez ikki marta bosish ikki recorder ochib, birini "yetim" qoldirardi.
    if (micStartingRef.current || callEndedRef.current) return;
    micStartingRef.current = true;
    stopSpeaking();
    let mediaStream: MediaStream | null = null;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const stream = mediaStream;
      const preferred = pickRecorderMime();
      const rec = preferred
        ? new MediaRecorder(stream, { mimeType: preferred })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) =>
        e.data.size > 0 && chunksRef.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recorderRef.current === rec) recorderRef.current = null;
        setRecording(false);
        if (callEndedRef.current) return;
        // Brauzer haqiqatda yozgan format (Safari: audio/mp4, Firefox: audio/ogg).
        const mime = recordedMime(rec.mimeType, chunksRef.current[0]?.type);
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size < MIN_AUDIO_BYTES) {
          setSttHint(t.trener.sttEmpty);
          return;
        }
        setRecognizing(true); // STT javobini kutayapmiz — foydalanuvchiga feedback
        // Arxiv (Batch C): sotuvchi ovozini fon rejimida saqlaymiz.
        if (sessionIdRef.current) {
          uploadClip(sessionIdRef.current, "sotuvchi", clipRef.current++, blob);
        }
        // To'liq aylana (TTFB) shu paytdan boshlanadi — sotuvchi gapirib bo'ldi.
        const micStop = performance.now();
        // Chrome webm yozadi, Aisha STT esa wav/mp3/ogg/m4a oladi — o'giramiz.
        const sttBlob = needsWav(mime) ? await toWav16k(blob) : blob;
        const form = new FormData();
        form.append("audio", sttBlob, `rec.${audioExt(sttBlob.type || mime)}`);
        try {
          const res = await fetchWithTimeout(
            "/api/stt",
            { method: "POST", body: form },
            VOICE_TIMEOUTS.stt,
          );
          if (res.ok) {
            const data = (await res.json()) as { text?: string };
            const sttMs = performance.now() - micStop;
            const heard = data.text?.trim();
            if (!heard) {
              setSttHint(t.trener.sttEmpty);
            } else {
              setRecognizing(false);
              await sendSellerRef.current(heard, { start: micStop, sttMs });
            }
          } else if (res.status === 501 || res.status === 503) {
            setSttHint(t.trener.sttUnavailable);
          } else {
            setSttHint(t.trener.sttFailed);
          }
        } catch (err) {
          // Deadline oshdi (sekin ulanish/VPN) yoki tarmoq xatosi — matn rejimiga.
          setSttHint(
            isTimeoutError(err) ? t.trener.fallbackStt : t.trener.sttFailed,
          );
        } finally {
          setRecognizing(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setSttHint(null);
    } catch {
      // Recorder ochilmasa mikrofon yoqilgancha qolmasin.
      mediaStream?.getTracks().forEach((tr) => tr.stop());
      recorderRef.current = null;
      setRecording(false);
      setSttHint(t.trener.micError);
    } finally {
      micStartingRef.current = false;
    }
  }, [stopSpeaking]);

  // Persona gapirayotganda jonli STT'ga audio yubormaymiz (echo va pul tejash);
  // sotuvchi gapira boshlasa onSpeechStart uni bo'lib, qayta ochadi.
  useEffect(() => {
    speakingRef.current = speaking;
    liveRef.current?.setMuted(speaking);
  }, [speaking]);

  useEffect(() => {
    setLiveAvailable(realtimeSttAvailable());
  }, []);

  const stopLive = useCallback(() => {
    liveRef.current?.stop();
    liveRef.current = null;
    setLiveOn(false);
    setLivePartial("");
  }, []);

  const toggleLive = useCallback(async () => {
    if (liveRef.current) {
      stopLive();
      return;
    }
    const sid = sessionIdRef.current;
    if (!sid || callEndedRef.current) {
      setSttHint(t.trener.liveFailed);
      return;
    }
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") rec.stop();
    setLiveConnecting(true);
    try {
      liveRef.current = await startRealtimeStt(sid, {
        onPartial: (text) => setLivePartial(text),
        onFinal: (text) => {
          setLivePartial("");
          void sendSellerRef.current(text, { start: performance.now(), sttMs: 0 });
        },
        onSpeechStart: () => {
          if (speakingRef.current) {
            chatAbortRef.current?.abort();
            stopSpeaking();
            liveRef.current?.setMuted(false);
          }
        },
        onError: () => {
          setSttHint(t.trener.liveFailed);
          stopLive();
        },
        onClose: () => stopLive(),
      });
      liveRef.current.setMuted(speakingRef.current);
      setLiveOn(true);
      setSttHint(null);
    } catch {
      setSttHint(t.trener.liveFailed);
      stopLive();
    } finally {
      setLiveConnecting(false);
    }
  }, [stopLive, stopSpeaking]);

  /** Faol qo'ng'iroqni to'xtatadi: mikrofon, ovoz, LLM oqimi. */
  const stopEverything = useCallback(() => {
    liveRef.current?.stop();
    liveRef.current = null;
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") rec.stop();
    chatAbortRef.current?.abort();
    stopSpeaking();
  }, [stopSpeaking]);

  /** Tugallanmagan sessiyani serverda "abandoned" qilib yopadi (sahifadan chiqish/qayta yuklash). */
  const abandonSession = useCallback(() => {
    const id = sessionIdRef.current;
    if (!id || callEndedRef.current || abandonedRef.current === id) return;
    if (typeof navigator === "undefined" || !navigator.sendBeacon) return;
    abandonedRef.current = id;
    navigator.sendBeacon(
      "/api/session",
      new Blob(
        [
          JSON.stringify({
            action: "finish",
            sessionId: id,
            status: "abandoned",
          }),
        ],
        { type: "application/json" },
      ),
    );
  }, []);

  // Sahifadan chiqilganda mikrofon/audio/oqim osilib qolmasin; tugallanmagan
  // sessiya "abandoned" bo'ladi.
  useEffect(() => {
    window.addEventListener("pagehide", abandonSession);
    return () => {
      window.removeEventListener("pagehide", abandonSession);
      abandonSession();
      stopEverything();
    };
  }, [abandonSession, stopEverything]);

  const finish = useCallback(async () => {
    const all = turnsRef.current;
    // Javob oqayotgan/yozilayotgan paytda yakunlash transkriptni chala
    // qoldirardi va mikrofon yoqilgancha qolardi.
    if (all.length === 0 || busyRef.current || recorderRef.current) return;
    stopSpeaking();
    setScoring(true);
    const transcript = all.slice(-MAX_SCORED_TURNS);
    try {
      const res = await fetch("/api/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          soha,
          persona,
          level,
          rejim,
          fokus: focus ?? undefined,
          ownProduct: activeOwnProduct ?? undefined,
            scenario: scenario ?? undefined,
          lesson: lessonRef.current ?? undefined,
          transcript,
          sessionId: sessionId ?? undefined,
        }),
      });
      if (res.status === 422) {
        setSttHint(t.trener.scoreTooShort);
        return;
      }
      // Xato javob (502/400) yoki noto'g'ri shakl bo'lsa — result ekraniga
      // o'tmaymiz (aks holda ResultView undefined breakdown'da qulaydi).
      const data = res.ok ? ((await res.json()) as Partial<ScoreResult>) : null;
      if (!data || typeof data.total !== "number" || !data.breakdown) {
        setSttHint(t.trener.scoreError);
        return;
      }
      callEndedRef.current = true;
      setScore(data as ScoreResult);
      // Mahalliy tarix (mock rejimda ham "Mening qo'ng'iroqlarim" / reyting
      // haqiqiy ma'lumot ko'rsatishi uchun). Supabase sozlansa ham zarar
      // bermaydi — ikkala manba birga ko'rsatilishi mumkin.
      addSession({
        id: `local-${Date.now()}`,
        at: Date.now(),
        soha,
        persona,
        level,
        total: data.total,
        weak: data.breakdown
          ? weakestBreakdown(
              data.breakdown as unknown as Record<string, number>,
            )
          : null,
      });
      setStage("result");
      // Onboarding checklist uchun HAQIQIY signal (mock rejimda ham jonli):
      // birinchi yakunlangan suhbatni lokal belgilaymiz.
      markFirstSessionDone();
      // Haftalik reja (10x-4): bugungi kun mashqi bajarildi deb belgilaymiz
      // (dushanba=0 asosli). Bugun qaysi persona bo'lishidan qat'i nazar —
      // "bugun mashq qilding" signali.
      markPlanDayDone((new Date().getDay() + 6) % 7);
      // Haftalik challenge (10x-5): challenge sessiyasi bo'lsa ballni yozamiz.
      if (isChallengeRef.current) recordChallengeScore(data.total);
      // Dars progressi: avval hech narsa yozilmasdi va 5–9 darslar abadiy yopiq edi.
      if (lessonRef.current) {
        const wasPassed = isLessonPassed(lessonRef.current);
        recordLessonResult(
          lessonRef.current,
          data.total,
          (Date.now() - callStartRef.current) / 1000,
        );
        if (!wasPassed && isLessonPassed(lessonRef.current)) {
          track("lesson_passed", { lesson: lessonRef.current, unit: unitOf(lessonRef.current)?.id, score: data.total });
        }
      }
      // Sessiyani orqa fonda saqlaymiz. Demo rejimda sessionId yo'q — so'rov
      // baribir 400 qaytarardi, yubormaymiz.
      if (sessionId) {
        void fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "finish",
            sessionId,
            soha,
            persona,
            level,
            transcript,
            status: "finished",
          }),
        }).catch(() => {});
      }
    } catch {
      setSttHint(t.trener.scoreError);
    } finally {
      setScoring(false);
    }
  }, [
    scenario,
    soha,
    persona,
    level,
    rejim,
    focus,
    activeOwnProduct,
    sessionId,
    stopSpeaking,
  ]);

  /** Yangi suhbatni serverda ochadi — sinov limiti shu yerda bir marta tekshiriladi. */
  const startSession = useCallback(async () => {
    setStarting(true);
    setSttHint(null);
    setTrialExhausted(false);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          soha,
          persona,
          level,
          niche: scenario ? scenario.nicheKey ?? "custom" : undefined,
          lesson: lessonRef.current ?? undefined,
        }),
      });
      if (res.status === 402) {
        setTrialExhausted(true);
        return;
      }
      if (!res.ok) {
        setSttHint(t.trener.sessionStartError);
        return;
      }
      const data = (await res.json()) as { sessionId?: string | null };
      // Har yangi qo'ng'iroq toza holatdan boshlanadi.
      callEndedRef.current = false;
      abandonedRef.current = null;
      callStartRef.current = Date.now();
      clipRef.current = 0;
      ttsFailRef.current = 0;
      commitTurns([]);
      sessionIdRef.current = data.sessionId ?? null;
      setSessionId(data.sessionId ?? null);
      setStage("chat");
    } catch {
      // Sessiya serverda tasdiqlanmasa, haq to'lanadigan providerga o'tmaymiz.
      setSttHint(t.trener.sessionStartError);
    } finally {
      setStarting(false);
    }
  }, [soha, persona, level, commitTurns, scenario]);

  const reset = () => {
    stopEverything();
    abandonSession();
    setStage("setup");
    commitTurns([]);
    setInput("");
    setSttHint(null);
    setTrialExhausted(false);
    isChallengeRef.current = false;
    lessonRef.current = null;
    setStreaming("");
    setScore(null);
    setInterest(null);
    setCoachHint(null);
    setSessionId(null);
    setClientName(null);
    setClientLavozim(null);
    setFocus(null);
    setMetrics({ stt: null, llmFirst: null, ttsFirst: null, total: null });
    setFallbackNote(null);
    ttsModeRef.current = "probe";
    ttsFailRef.current = 0;
    clipRef.current = 0;
  };

  // ---------- render ----------
  if (!ready) return <AppLoading />;

  if (stage === "setup") {
    return (
      <PageShell>
        {scenario && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                {t.trener.scenarioActive}
              </p>
              <p className="truncate font-semibold">{scenario.title}</p>
            </div>
            <div className="flex gap-2">
              <a href="/ssenariy" className="rounded-full border border-[var(--border)] px-3 py-1.5 text-sm">
                {t.trener.scenarioEdit}
              </a>
              <button
                type="button"
                onClick={() => setScenario(null)}
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-sm"
              >
                {t.trener.scenarioClear}
              </button>
            </div>
          </div>
        )}
        <SetupPanel
          soha={soha}
          persona={persona}
          level={level}
          rejim={rejim}
          tilRejimi={tilRejimi}
          onSoha={setSoha}
          onPersona={(p) => {
            personaTouchedRef.current = true;
            setPersona(p);
          }}
          onLevel={setLevel}
          onRejim={setRejim}
          onTilRejimi={setTilRejimi}
          onStart={() => setStage("miccheck")}
          ownProductName={
            ownProduct
              ? ownProduct.product.length > 32
                ? `${ownProduct.product.slice(0, 31)}…`
                : ownProduct.product
              : null
          }
          useOwnProduct={useOwnProduct}
          onUseOwnProduct={setUseOwnProduct}
          recommendedPersona={recommendedPersona}
          starting={starting}
          errorHint={trialExhausted ? t.trener.trialExhausted : null}
          errorCta={
            trialExhausted
              ? { label: t.trener.trialExhaustedCta, href: "/tariflar" }
              : null
          }
        />
      </PageShell>
    );
  }

  if (stage === "miccheck") {
    return (
      <PageShell>
        <MicCheck
          onBack={() => setStage("setup")}
          onContinue={() => void startSession()}
          starting={starting}
        />
        {trialExhausted && (
          <p role="alert" className="mt-3 text-sm text-[color:var(--bad)]">
            {t.trener.trialExhausted}{" "}
            <a href="/tariflar" className="underline underline-offset-2">
              {t.trener.trialExhaustedCta}
            </a>
          </p>
        )}
        {sttHint && !trialExhausted && (
          <p role="alert" className="mt-3 text-sm text-[color:var(--bad)]">
            {sttHint}
          </p>
        )}
      </PageShell>
    );
  }

  if (stage === "chat") {
    return (
      <PageShell>
        <CallView
          clientName={effectiveClientName}
          clientLavozim={clientLavozim}
          persona={persona}
          personaLabel={t.personalar[persona]}
          sohaLabel={scenario ? scenario.industry : t.sohalar[soha]}
          rejimLabel={
            rejim === "qongiroq"
              ? t.trener.rejimQongiroq
              : t.trener.rejimYuzmaYuz
          }
          level={level}
          interest={interest}
          coachHint={coachHint}
          metrics={metrics}
          fallbackNote={fallbackNote}
          turns={turns}
          streaming={streaming}
          input={input}
          busy={busy}
          recording={recording}
          recognizing={recognizing}
          speaking={speaking}
          scoring={scoring}
          onInput={setInput}
          onSend={() => void sendSeller(input)}
          onMic={() => void toggleMic()}
          onType={() => {
            if (speaking) stopSpeaking();
          }}
          onFinish={() => {
            stopLive();
            finish();
          }}
          live={
            liveAvailable && sessionId
              ? { on: liveOn, connecting: liveConnecting, partial: livePartial, onToggle: () => void toggleLive() }
              : null
          }
        />
        {sttHint && (
          <p
            role="alert"
            className="mt-3 text-center text-xs text-[color:var(--warn)]"
          >
            {sttHint}
          </p>
        )}
      </PageShell>
    );
  }

  // result
  return (
    <PageShell title={t.natija.title}>
      {score && lessonId && (
        <div className="mb-4 flex justify-end">
          <a
            href={`/dars/${lessonId}`}
            className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-medium"
          >
            ← {t.dars.backToLesson}
          </a>
        </div>
      )}
      {score && <ResultView score={score} transcript={turns} onAgain={reset} />}
    </PageShell>
  );
}
