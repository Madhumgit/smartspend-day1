import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { askAssistant, askAssistantVoice, getCategories, getVoiceStatus, saveEntry, undoEntry } from "./entries";
import useVoiceRecorder from "./useVoiceRecorder.js";
import MascotWidget from "./MascotWidget.jsx";
import { getCurrency, money, monthTitle, prettyDate, todayISO } from "./format.js";

const AssistantContext = createContext(null);

export const LANGUAGES = [
  { code: "auto", label: "Auto detect" },
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "हिंदी (Hindi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml-IN", label: "മലയാളം (Malayalam)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "od-IN", label: "ଓଡ଼ିଆ (Odia)" },
  { code: "pa-IN", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
];

export const PAGE_LINES = {
  dashboard: { idle: "Here's your money at a glance. Ask me how this month is going.", gesture: "wave" },
  expenses: { idle: "Tell me an expense like '500 on food via UPI', or ask me to calculate something.", gesture: "point" },
  analysis: { idle: "Ask me about this week or month, or say 'explain my spending'.", gesture: "nod" },
  profile: { idle: "Keep your goals and financial memory up to date — I use them in every answer.", gesture: "wave" },
};

export function pageKeyFromPath(pathname = "/") {
  const key = pathname.split("/")[1];
  return PAGE_LINES[key] ? key : "dashboard";
}

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function makeSessionKey() {
  const existing = readStored("smartspend_session", "");
  if (existing) return existing;
  const fresh = `sess-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  writeStored("smartspend_session", fresh);
  return fresh;
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant must be used inside AssistantProvider");
  return ctx;
}

export function AssistantProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const pageKey = pageKeyFromPath(location.pathname);
  const sessionKey = useRef(makeSessionKey()).current;

  // ---- state ---------------------------------------------------------------
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState(PAGE_LINES[pageKey].idle);
  const [captionKind, setCaptionKind] = useState("idle");
  const [emotion, setEmotion] = useState("happy");
  const [gesture, setGesture] = useState(PAGE_LINES[pageKey].gesture);
  const [mouth, setMouth] = useState(0);
  const [lastHeard, setLastHeard] = useState("");
  const [lastTurn, setLastTurn] = useState(null);
  const [history, setHistory] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [draftErrors, setDraftErrors] = useState({});
  const [savingDraft, setSavingDraft] = useState("");
  const [sources, setSources] = useState([]);
  const [generatedBy, setGeneratedBy] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [micPending, setMicPending] = useState(false);
  const [voice, setVoice] = useState({ ready: null, tts_model: "", stt_model: "", chat_model: "" });
  const [categories, setCategories] = useState([]);
  const [input, setInput] = useState("");
  const [language, setLanguageState] = useState(() => readStored("smartspend_lang", "auto"));
  const [monthContext, setMonthContextState] = useState(null);
  const [navigateTo, setNavigateTo] = useState(null);   // { page, period } from voice nav
  const [undoId, setUndoId] = useState(null);            // transaction id to undo
  const [pendingQuestion, setPendingQuestion] = useState(null); // clarifying question to ask

  // ---- refs -----------------------------------------------------------------
  const reqRef = useRef(0);
  const abortRef = useRef(null);
  const audioElRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(0);
  const lipTimerRef = useRef(0);
  const speakingRef = useRef(false);
  const celebrateTimer = useRef(0);
  const lastTurnRef = useRef(null);
  const historyRef = useRef(history);
  const languageRef = useRef(language);
  const pageRef = useRef(pageKey);
  const categoriesRef = useRef(categories);
  const navigateRef = useRef(null);
  const undoRef = useRef(null);
  const questionRef = useRef(null);
  const recorderRef = useRef(null);
  const recordingRef = useRef(false);
  const micPendingRef = useRef(false);
  const runVoiceRef = useRef(null);
  const monthContextRef = useRef(null);

  historyRef.current = history;
  languageRef.current = language;
  pageRef.current = pageKey;
  categoriesRef.current = categories;
  navigateRef.current = navigateTo;
  undoRef.current = undoId;
  questionRef.current = pendingQuestion;

  const setLanguage = useCallback((code) => {
    setLanguageState(code);
    writeStored("smartspend_lang", code);
  }, []);

  const languageParam = () => (languageRef.current && languageRef.current !== "auto" ? languageRef.current : undefined);

  const historyPayload = () => {
    const turns = [];
    [...historyRef.current]
      .reverse()
      .slice(-3)
      .forEach((turn) => {
        if (turn.heard) turns.push({ role: "user", content: turn.heard });
        if (turn.speech) turns.push({ role: "assistant", content: turn.speech });
      });
    return turns.slice(-6);
  };

  // ---- audio playback, lip sync and interruption ----------------------------
  const stopLip = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (lipTimerRef.current) {
      window.clearInterval(lipTimerRef.current);
      lipTimerRef.current = 0;
    }
    speakingRef.current = false;
    setSpeaking(false);
    setMouth(0);
  }, []);

  const stopAudio = useCallback(() => {
    const el = audioElRef.current;
    if (el) {
      el.onended = null;
      el.onerror = null;
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        /* not ready */
      }
    }
    stopLip();
  }, [stopLip]);

  const ensureAudio = () => {
    if (audioElRef.current) return audioElRef.current;
    const el = new Audio();
    el.preload = "auto";
    audioElRef.current = el;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return el;
      const ctx = new Ctx();
      let source = null;
      try {
        source = ctx.createMediaElementSource(el);
      } catch {
        source = null;
      }
      if (source) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
      }
    } catch {
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    return el;
  };

  const startLip = () => {
    if (rafRef.current || lipTimerRef.current) return;
    const analyser = analyserRef.current;
    if (analyser && typeof requestAnimationFrame === "function") {
      const data = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (now) => {
        if (!speakingRef.current) return;
        if (now - last >= 60) {
          last = now;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          setMouth(rms < 0.012 ? 1 : rms < 0.045 ? 2 : rms < 0.09 ? 3 : 4);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } else {
      const cycle = [2, 4, 3, 1, 3, 4, 2];
      let i = 0;
      lipTimerRef.current = window.setInterval(() => {
        i += 1;
        setMouth(cycle[i % cycle.length]);
      }, 130);
    }
  };

  const playAudio = async (dataUri) => {
    if (!dataUri) return;
    stopAudio();
    const el = ensureAudio();
    // Play via a blob URL: a MediaElementSource fed by a data: URI can give a
    // silent analyser in Chrome, which would freeze the mouth. Blob playback
    // guarantees the loudness (lip-sync) signal is real.
    let objectUrl = null;
    try {
      const blob = await (await fetch(dataUri)).blob();
      objectUrl = URL.createObjectURL(blob);
      el.src = objectUrl;
    } catch {
      el.src = dataUri;
    }
    el.onended = () => {
      stopLip();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    el.onerror = () => {
      stopLip();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setNotice("Audio could not be played here. Read the caption or tap Repeat.");
    };
    speakingRef.current = true;
    setSpeaking(true);
    setNotice("");
    const ctx = audioCtxRef.current;
    const unlocked = ctx && ctx.state === "suspended" ? ctx.resume().catch(() => {}) : Promise.resolve();
    unlocked
      .then(() => el.play())
      .then(() => {
        if (speakingRef.current) startLip();
      })
      .catch(() => {
        speakingRef.current = false;
        setSpeaking(false);
        setMouth(0);
        setNotice("The browser blocked audio for this reply — tap Repeat to hear it.");
      });
  };

  const clearCelebrate = useCallback(() => {
    if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
    celebrateTimer.current = 0;
    setCelebrating(false);
  }, []);

  const interruptAll = useCallback(() => {
    reqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopAudio();
    clearCelebrate();
    setBusy(false);
    setMouth(0);
    if (recorderRef.current) recorderRef.current.cancel();
  }, [clearCelebrate, stopAudio]);

  const setMonthContext = useCallback((month) => {
    const next = month || null;
    if (monthContextRef.current === next) return;
    monthContextRef.current = next;
    setMonthContextState(next);
    interruptAll();
    historyRef.current = [];
    setHistory([]);
    lastTurnRef.current = null;
    setLastTurn(null);
    setLastHeard("");
    setSources([]);
    setGeneratedBy(null);
    setNotice("");
    if (next) {
      setCaption(`Now focused on ${monthTitle(next)}. Ask about this month, or say "previous month" to review earlier records.`);
      setCaptionKind("info");
      setGesture("point");
    }
  }, [interruptAll]);

  // ---- message handling -----------------------------------------------------
  const clearTurnExtras = () => {
    clearCelebrate();
    if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
    celebrateTimer.current = 0;
    setCelebrating(false);
  };

  const failTurn = (heard, err, hint = "") => {
    clearTurnExtras();
    lastTurnRef.current = null;
    setLastTurn(null);
    const message = (err && err.message) || "Something went wrong.";
    setCaption(message);
    setCaptionKind("error");
    setEmotion("worried");
    setGesture("nod");
    setSources([]);
    setGeneratedBy(null);
    if (heard !== undefined) setLastHeard(heard || "");
    let extra = hint;
    if (!extra && err && err.status === 429) extra = "Too many requests — wait a moment and try again.";
    setNotice(extra);
  };

  const absorb = (res, heard) => {
    clearTurnExtras();
    const speech = res.speech || "";
    lastTurnRef.current = res;
    setLastTurn(res);
    setCaption(speech);
    setCaptionKind("reply");
    if (heard !== undefined) setLastHeard(heard);
    setEmotion(res.emotion || "happy");
    setGesture(res.gesture || "nod");
    setSources(res.sources || []);
    setGeneratedBy(res.generated_by || null);
    setVoice((v) => ({ ...v, ready: Boolean(res.voice_ready) }));
    setMouth(0);

    // Voice navigation: React changes page without a click.
    if (res.navigate) {
      setNavigateTo(res.navigate);
      setNotice(`Opening ${res.navigate.page}.`);
    }

    // Undo: remember the last auto-saved transaction id.
    if (res.undo_id) {
      setUndoId(res.undo_id);
    } else if (res.action !== "saved") {
      setUndoId(null);
    }

    // Clarifying question from the backend.
    if (res.question) {
      setPendingQuestion(res.question);
    } else if (res.action !== "ask") {
      setPendingQuestion(null);
    }

    // Auto-saved entries: refresh categories so envelopes update.
    if ((res.entries || []).length) {
      reloadCategories();
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
    }

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      heard: heard || "",
      speech,
      intent: res.intent || "",
      action: res.action || "",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setHistory((h) => [entry, ...h].slice(0, 8));
    if ((res.drafts || []).length) {
      const stamp = Date.now();
      setDrafts(res.drafts.map((d, i) => ({ ...d, key: `${stamp}-${i}` })));
      setDraftErrors({});
    }
    const notes = [];
    if (!res.audio) {
      if (!res.voice_ready) notes.push("Voice is off: add SARVAM_API_KEY to backend/.env (not backend/.env.example) and restart Django. Text answers still work.");
      else if (res.audio_error) notes.push(`Voice audio was unavailable: ${res.audio_error}`);
    }
    if (res.llm_error && res.generated_by !== "sarvam") notes.push("Sarvam AI is busy right now, so this reply comes from SmartSpend's deterministic rules.");
    setNotice(notes.join(" "));
    if (res.audio) playAudio(res.audio);
    window.dispatchEvent(new CustomEvent("smartspend:assistant-turn", { detail: res }));
  };

  const runText = async (raw) => {
    const text = String(raw ?? "").trim();
    if (!text) return;
    interruptAll();
    setOpen(true);
    const my = ++reqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setNotice("");
    setLastHeard("");
    setSources([]);
    setGeneratedBy(null);
    try {
      const res = await askAssistant(
        {
          text: text.slice(0, 400),
          page: pageRef.current,
          session_key: monthContextRef.current ? `${sessionKey}-${monthContextRef.current}` : sessionKey,
          month: monthContextRef.current || undefined,
          language: languageParam(),
          history: historyPayload(),
        },
        controller.signal,
      );
      if (my !== reqRef.current) return;
      setBusy(false);
      absorb(res, text);
    } catch (err) {
      if (my !== reqRef.current || (err && err.name === "AbortError")) return;
      setBusy(false);
      failTurn(text, err);
    }
  };

  const runVoice = async (blob) => {
    const my = ++reqRef.current;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setNotice("");
    setLastHeard("");
    setSources([]);
    setGeneratedBy(null);
    try {
      const res = await askAssistantVoice(
        {
          blob,
          page: pageRef.current,
          session_key: monthContextRef.current ? `${sessionKey}-${monthContextRef.current}` : sessionKey,
          month: monthContextRef.current || undefined,
          language: languageParam(),
          history: historyPayload(),
        },
        controller.signal,
      );
      if (my !== reqRef.current) return;
      setBusy(false);
      absorb(res, res.transcript || "");
    } catch (err) {
      if (my !== reqRef.current || (err && err.name === "AbortError")) return;
      setBusy(false);
      failTurn("", err, "Your recording was not stored. Check your connection or type your question instead.");
    }
  };
  runVoiceRef.current = runVoice;

  // ---- microphone -----------------------------------------------------------
  const recorder = useVoiceRecorder((blob) => runVoiceRef.current?.(blob));
  recorderRef.current = recorder;
  recordingRef.current = recorder.recording;

  useEffect(() => {
    micPendingRef.current = micPending;
  }, [micPending]);

  const startVoice = async () => {
    if (recordingRef.current || micPendingRef.current) return;
    interruptAll();
    setOpen(true);
    setNotice("");
    setLastHeard("");
    micPendingRef.current = true;
    setMicPending(true);
    try {
      await recorder.start();
    } catch (err) {
      micPendingRef.current = false;
      setMicPending(false);
      const name = (err && err.name) || "";
      let message = (err && err.message) || "Microphone isn't available right now. You can type your question below.";
      if (name === "NotAllowedError" || name === "SecurityError") {
        message = "Microphone permission was blocked. Allow microphone access in your browser settings, or type your question below.";
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        message = "No microphone was found. Connect one and try again, or type your question below.";
      } else if (name === "NotReadableError") {
        message = "Your microphone is busy in another app. Close it and try again, or type instead.";
      }
      failTurn("", { message });
      return;
    }
    micPendingRef.current = false;
    setMicPending(false);
  };

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recordingRef.current) recorderRef.current.stop();
  }, []);

  const cancelRequest = () => {
    reqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setBusy(false);
    setCaption("Cancelled. Ask me again whenever you are ready.");
    setCaptionKind("info");
    setEmotion("happy");
    setGesture("nod");
    setNotice("");
  };

  const repeat = () => {
    const turn = lastTurnRef.current;
    if (!turn) {
      setNotice("Ask me something first, and I can repeat the reply.");
      return;
    }
    if (turn.audio) {
      playAudio(turn.audio);
      return;
    }
    setNotice(
      turn.voice_ready
        ? "No audio was returned for that reply, so there is nothing to replay."
        : "Voice is off: add SARVAM_API_KEY to backend/.env (not backend/.env.example) and restart Django. The caption shows the full reply.",
    );
  };

  // ---- page-facing helpers ----------------------------------------------------
  const react = (nextEmotion = "happy", nextGesture = "nod", message = "", kind = "reply") => {
    clearCelebrate();
    lastTurnRef.current = null;
    setLastTurn(null);
    setCaption(message);
    setCaptionKind(kind);
    setLastHeard("");
    setEmotion(nextEmotion);
    setGesture(nextGesture);
    setSources([]);
    setGeneratedBy(null);
    setNotice("");
    setMouth(0);
    if (nextEmotion === "excited" || nextEmotion === "celebration") {
      setCelebrating(true);
      celebrateTimer.current = window.setTimeout(() => setCelebrating(false), 1800);
    }
  };

  /** Ask the assistant on behalf of a page (calculator, quick-add). Race-safe. */
  const askFromPage = async (text, { voice: withVoice = true, page = pageRef.current, month = monthContextRef.current } = {}) => {
    const clean = String(text || "").trim().slice(0, 400);
    if (!clean) return null;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setBusy(false);
    }
    const my = ++reqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    if (withVoice) {
      stopAudio();
      clearCelebrate();
      setCelebrating(false);
    }
    const res = await askAssistant(
      {
        text: clean,
        page,
        session_key: month ? `${sessionKey}-${month}` : sessionKey,
        month: month || undefined,
        language: languageParam(),
        history: historyPayload(),
        voice: withVoice,
      },
      controller.signal,
    );
    if (my !== reqRef.current) return null;
    if (withVoice) absorb(res, clean);
    return res;
  };

  // ---- drafts -----------------------------------------------------------------
  const updateDraft = (key, patch) => setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const discardDraft = (key) => {
    setDrafts((list) => list.filter((d) => d.key !== key));
    setDraftErrors((e) => ({ ...e, [key]: "" }));
  };
  const saveDraft = async (draft) => {
    if (savingDraft) return;
    const categoryName = (draft.category_name || "").trim();
    if (!draft.amount || Number(draft.amount) <= 0) {
      setDraftErrors((e) => ({ ...e, [draft.key]: "Enter an amount greater than zero before saving." }));
      return;
    }
    if (!draft.category && !categoryName) {
      setDraftErrors((e) => ({ ...e, [draft.key]: "Pick a category or type a new category name." }));
      return;
    }
    setSavingDraft(draft.key);
    setDraftErrors((e) => ({ ...e, [draft.key]: "" }));
    try {
      const body = {
        amount: Number(draft.amount),
        type: draft.type === "income" ? "income" : "expense",
        date: draft.date || todayISO(),
        description: (draft.description || "").slice(0, 200),
        payment_method: draft.payment_method || "",
        category: draft.category || undefined,
        new_category_name: draft.category ? undefined : categoryName,
      };
      const saved = await saveEntry(body, "assistant");
      setDrafts((list) => list.filter((d) => d.key !== draft.key));
      reloadCategories();
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
      const label = (saved && saved.category_name) || categoryName || "your category";
      react(
        "excited",
        "jump",
        `Saved ${money(draft.amount, { currency: getCurrency() })} — ${label} on ${prettyDate(draft.date || todayISO(), { short: true })}. Your budget and reports are updated.`,
        "reply",
      );
    } catch (err) {
      setDraftErrors((e) => ({ ...e, [draft.key]: (err && err.message) || "Could not save this draft." }));
    } finally {
      setSavingDraft("");
    }
  };

  const undoLastEntry = async () => {
    if (!undoId) return;
    try {
      await undoEntry(undoId);
      setUndoId(null);
      reloadCategories();
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
      react("happy", "nod", "Undone. The entry was removed.", "info");
    } catch (err) {
      setUndoId(null);
      react("worried", "nod", "Could not undo that entry.", "error");
    }
  };

  // ---- lifecycle ----------------------------------------------------------------
  const reloadCategories = useCallback(() => {
    getCategories()
      .then((list) => setCategories((list || []).filter((c) => c.is_active)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    reloadCategories();
    getVoiceStatus()
      .then((v) => setVoice((prev) => ({ ...prev, ...v })))
      .catch(() => {});
    const onRefresh = () => reloadCategories();
    window.addEventListener("smartspend:refresh", onRefresh);
    return () => window.removeEventListener("smartspend:refresh", onRefresh);
  }, [reloadCategories]);

  // Voice navigation: change page without a click when the backend returns {navigate}.
  useEffect(() => {
    if (!navigateTo) return;
    const pageMap = { home: "/", envelopes: "/envelopes", calendar: "/calendar", analysis: "/analysis" };
    const target = pageMap[navigateTo.page];
    if (target) {
      navigate(target);
      setNotice(`Opened ${navigateTo.page}.`);
    }
    setNavigateTo(null);
  }, [navigateTo, navigate]);

  useEffect(() => {
    const line = PAGE_LINES[pageKey];
    setCaption(line.idle);
    setCaptionKind("idle");
    setEmotion("happy");
    setGesture(line.gesture);
    setSources([]);
    setGeneratedBy(null);
    setLastHeard("");
    setNotice("");
    setInput("");
    // Do not abort an in-flight request when navigating; only refresh the idle caption.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  useEffect(() => {
    if (pageKey !== "expenses") setMonthContext(null);
  }, [pageKey, setMonthContext]);

  useEffect(
    () => () => {
      reqRef.current += 1;
      if (abortRef.current) abortRef.current.abort();
      const el = audioElRef.current;
      if (el) {
        try {
          el.pause();
        } catch {
          /* ignore */
        }
      }
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (lipTimerRef.current) window.clearInterval(lipTimerRef.current);
      if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state !== "closed") {
        try {
          ctx.close();
        } catch {
          /* ignore */
        }
      }
    },
    [],
  );

  const openPanel = () => {
    setOpen(true);
    if (captionKind === "idle" && !caption) {
      const line = PAGE_LINES[pageKey];
      setCaption(line.idle);
      setGesture(line.gesture);
    }
  };
  const openAndListen = () => {
    setOpen(true);
    startVoice();
  };
  const submitText = (raw) => runText(raw);

  const phase = recorder.recording || micPending
    ? "listening"
    : busy
      ? "thinking"
      : speaking
        ? "speaking"
        : celebrating
          ? "celebrating"
          : captionKind === "error"
            ? "error"
            : "idle";

  const value = {
    open,
    setOpen,
    openPanel,
    collapse: () => setOpen(false),
    openAndListen,
    phase,
    emotion,
    gesture,
    mouth,
    caption,
    captionKind,
    lastHeard,
    lastTurn,
    history,
    drafts,
    draftErrors,
    savingDraft,
    sources,
    generatedBy,
    notice,
    speaking,
    busy,
    recording: recorder.recording,
    seconds: recorder.seconds,
    micPending,
    voice,
    language,
    setLanguage,
    input,
    setInput,
    submitText,
    startVoice,
    stopRecording,
    stopSpeaking: stopAudio,
    repeat,
    cancelRequest,
    react,
    askFromPage,
    saveDraft,
    discardDraft,
    updateDraft,
    categories,
    pageKey,
    sessionKey,
    monthContext,
    setMonthContext,
    navigateTo,
    undoId,
    pendingQuestion,
    undoLastEntry,
  };

  return (
    <AssistantContext.Provider value={value}>
      {children}
      <MascotWidget />
    </AssistantContext.Provider>
  );
}
