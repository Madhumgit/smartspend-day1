import { useCallback, useEffect, useRef, useState } from "react";
import { getVoiceStatus, saveEntry, talkToCharacter, talkToCharacterVoice } from "./entries";
import MoneyBuddy from "./MoneyBuddy.jsx";
import useVoiceRecorder from "./useVoiceRecorder.js";
import { MicIcon, SendIcon } from "./icons.jsx";
import { categoryColor, formatAmount } from "./envelopeUi.js";

const WELCOME = "Hi! I'm your Money Buddy. Tap an envelope to check its spending, or just ask me anything about your money.";
const ENTRANCES = ["jump", "peek", "walk"];
const MAX_HISTORY = 8;

export default function EnvelopeAssistant({ envelopes = [], openedId = null, onSaved }) {
  const [entrance, setEntrance] = useState({ kind: "jump", tick: 0 });
  const [emotion, setEmotion] = useState("happy");
  const [gesture, setGesture] = useState("wave");
  const [speech, setSpeech] = useState(WELCOME);
  const [talking, setTalking] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [message, setMessage] = useState("");
  const [heard, setHeard] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState("");
  const [voice, setVoice] = useState({ ready: null, tts_model: "", stt_model: "" });

  const requestId = useRef(0);
  const speechTimer = useRef(null);
  const audioRef = useRef(null);
  const historyRef = useRef([]);
  const lastInputMethod = useRef("text");
  const opened = envelopes.find((envelope) => envelope.id === openedId);
  const accentIndex = Math.max(0, envelopes.findIndex((envelope) => envelope.id === openedId));
  const accent = opened ? categoryColor(opened, accentIndex) : "#48d8b0";

  const stopSpeech = useCallback(() => {
    window.clearTimeout(speechTimer.current);
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audioRef.current = null;
    }
    setTalking(false);
  }, []);

  useEffect(() => {
    let alive = true;
    getVoiceStatus()
      .then((status) => alive && setVoice(status))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => () => {
    window.clearTimeout(speechTimer.current);
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audioRef.current = null;
    }
  }, []);

  function say(text, audioData) {
    stopSpeech();
    setSpeech(text);
    setTalking(true);
    if (audioData) {
      const audio = new Audio(audioData);
      audioRef.current = audio;
      const finish = () => {
        if (audioRef.current !== audio) return;
        window.clearTimeout(speechTimer.current);
        audioRef.current = null;
        setTalking(false);
      };
      audio.onended = finish;
      audio.onerror = finish;
      const maxMs = Math.max(4000, Math.min(60000, text.length * 280));
      speechTimer.current = window.setTimeout(() => {
        if (audioRef.current === audio) {
          audio.pause();
          audioRef.current = null;
          setTalking(false);
        }
      }, maxMs);
      audio.play().catch(finish);
    } else {
      speechTimer.current = window.setTimeout(
        () => setTalking(false),
        Math.max(1500, Math.min(6000, text.length * 45)),
      );
    }
  }

  function applyResult(response, { userText = null, remember = false } = {}) {
    const text = response.speech || "…";
    if (response.voice_ready !== undefined) {
      setVoice((current) => ({ ...current, ready: response.voice_ready }));
    }
    setEmotion(response.emotion || "happy");
    setGesture(response.gesture || "wave");
    setDrafts(response.drafts || []);
    setNotice(response.audio_error || "");
    if (remember) {
      const next = [...historyRef.current];
      if (userText) next.push({ role: "user", content: userText });
      next.push({ role: "assistant", content: text });
      historyRef.current = next.slice(-MAX_HISTORY);
    }
    say(text, response.audio);
  }

  async function askCharacter(category, text) {
    const current = ++requestId.current;
    setWaiting(true);
    setNotice("");
    try {
      const response = await talkToCharacter(category, text, historyRef.current);
      if (current !== requestId.current) return;
      applyResult(response, { userText: text, remember: Boolean(text) });
    } catch (error) {
      if (current !== requestId.current) return;
      stopSpeech();
      setEmotion("worried");
      setGesture("nod");
      setSpeech(error.message || "Something went wrong. Please try again.");
    } finally {
      if (current === requestId.current) setWaiting(false);
    }
  }

  useEffect(() => {
    stopSpeech();
    setDrafts([]);
    setMessage("");
    setHeard("");
    setNotice("");
    historyRef.current = [];
    if (!openedId) {
      requestId.current += 1;
      setWaiting(false);
      setEmotion("happy");
      setGesture("wave");
      setSpeech(WELCOME);
      return;
    }
    const envelope = envelopes.find((item) => item.id === openedId);
    setEntrance({ kind: ENTRANCES[Math.floor(Math.random() * ENTRANCES.length)], tick: Date.now() });
    setEmotion(envelope && ["low", "over"].includes(envelope.status) ? "worried" : "happy");
    setGesture("wave");
    setSpeech(`Let me check your ${envelope?.name || "money"} envelope…`);
    askCharacter(openedId, "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId]);

  async function handleClip(blob) {
    const current = ++requestId.current;
    stopSpeech();
    setWaiting(true);
    setNotice("");
    lastInputMethod.current = "voice";
    try {
      const response = await talkToCharacterVoice(openedId, blob, historyRef.current);
      if (current !== requestId.current) return;
      const userText = response.transcript || "";
      setHeard(userText);
      applyResult(response, { userText, remember: Boolean(userText) });
    } catch (error) {
      if (current !== requestId.current) return;
      stopSpeech();
      setEmotion("worried");
      setGesture("nod");
      setSpeech(error.message || "I couldn't hear that. Please try again.");
    } finally {
      if (current === requestId.current) setWaiting(false);
    }
  }

  const { recording, seconds, start, stop } = useVoiceRecorder(handleClip);

  async function toggleMic() {
    if (waiting) return;
    if (recording) {
      stop();
      return;
    }
    if (voice.ready === false) {
      setEmotion("worried");
      setGesture("nod");
      setNotice("Voice is off: add SARVAM_API_KEY to backend/.env (not backend/.env.example) and restart Django.");
      return;
    }
    stopSpeech();
    setNotice("");
    setHeard("");
    try {
      await start();
    } catch (error) {
      setEmotion("worried");
      setGesture("nod");
      setSpeech(error.message || "Could not start the microphone.");
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const text = message.trim();
    if (!text || waiting || recording) return;
    lastInputMethod.current = "text";
    setMessage("");
    setHeard(text);
    setDrafts([]);
    setNotice("");
    await askCharacter(openedId, text);
  }

  async function saveDraft(draft) {
    const current = requestId.current;
    setWaiting(true);
    setNotice("");
    try {
      await saveEntry(draft, lastInputMethod.current);
      if (current !== requestId.current) return;
      setDrafts([]);
      await onSaved?.();
      if (current !== requestId.current) return;
      await askCharacter(openedId, "");
    } catch (error) {
      if (current !== requestId.current) return;
      stopSpeech();
      setEmotion("worried");
      setGesture("nod");
      setSpeech(error.message || "Could not save that draft. Please try again.");
      setWaiting(false);
    }
  }

  const stageStatus = recording
    ? `Listening ${seconds}s — tap mic to stop`
    : waiting
      ? "Thinking…"
      : talking
        ? "Speaking…"
        : opened
          ? "Ready to help"
          : "Tap an envelope or say hi";
  const voiceOnline = voice.ready === true;

  return (
    <aside className={`buddy-panel${recording ? " is-listening" : ""}`} aria-label="Money Buddy assistant">
      <header className="buddy-head">
        <div className="buddy-heading">
          <span className="eyebrow">YOUR MONEY BUDDY</span>
          <h2>
            {opened ? (
              <>Chatting about <em style={{ color: accent }}>{opened.name}</em></>
            ) : (
              "Ask me anything"
            )}
          </h2>
        </div>
        <span
          className={`buddy-voice-chip${voiceOnline ? " is-ready" : ""}`}
          title={
            voiceOnline
              ? `Voice: Sarvam ${voice.tts_model || "Bulbul"} (TTS) + ${voice.stt_model || "Saaras"} (STT)`
              : "Add SARVAM_API_KEY to backend/.env (not backend/.env.example) and restart Django to turn on Sarvam voice."
          }
        >
          <i aria-hidden="true" />
          {voice.ready === null ? "Sarvam voice" : voiceOnline ? "Voice on" : "Voice off"}
        </span>
      </header>

      <div className={`buddy-stage${recording ? " is-listening" : ""}${talking ? " is-speaking" : ""}`}>
        <span className="buddy-glow" aria-hidden="true" />
        {recording && (
          <span className="buddy-rings" aria-hidden="true"><i /><i /><i /></span>
        )}
        <div
          className={`buddy-character-wrap entrance-${entrance.kind}`}
          key={entrance.tick}
        >
          <MoneyBuddy emotion={emotion} gesture={gesture} talking={talking} listening={recording} />
        </div>
        <span className="buddy-stage-tag" aria-live="polite">
          {recording && <i className="rec-dot" aria-hidden="true" />}
          {stageStatus}
        </span>
      </div>

      <div className="buddy-dialog">
        {heard && (
          <p className="buddy-heard">
            <span>{lastInputMethod.current === "voice" ? "You said" : "You"}</span>
            {heard}
          </p>
        )}
        <div className="buddy-speech" aria-live="polite">
          {talking && (
            <span className="buddy-wave" aria-hidden="true"><i /><i /><i /><i /></span>
          )}
          <p>{speech}</p>
        </div>
        {notice && <p className="buddy-notice" role="status">{notice}</p>}
        {drafts.length > 0 && (
          <div className="buddy-drafts" aria-label="Draft entries waiting to be saved">
            {drafts.map((draft, index) => (
              <div className="draft-card" key={`${draft.category}-${draft.amount}-${draft.date}-${index}`}>
                <div className="draft-info">
                  <small>{draft.type === "income" ? "Income draft" : "Draft ready"}</small>
                  <span><strong>{formatAmount(draft.amount)}</strong> for {draft.category_name}</span>
                </div>
                <button type="button" className="draft-save" disabled={waiting} onClick={() => saveDraft(draft)}>
                  Save draft
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <form className="buddy-chat-form" onSubmit={sendMessage}>
        <button
          type="button"
          className={`mic-button${recording ? " is-recording" : ""}`}
          onClick={toggleMic}
          disabled={waiting}
          aria-label={recording ? "Stop recording and send" : "Ask Money Buddy with your voice"}
          aria-pressed={recording}
          title={recording ? "Stop and send" : "Speak to Money Buddy (Sarvam Saaras + Bulbul)"}
        >
          {recording ? <span className="stop-square" aria-hidden="true" /> : <MicIcon />}
        </button>
        <input
          aria-label="Message your Money Buddy"
          placeholder={recording ? "Listening…" : opened ? `Ask about ${opened.name} or say “500 on food”…` : "Ask me anything or say “500 on food”…"}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={300}
          disabled={waiting || recording}
          autoComplete="off"
        />
        <button
          type="submit"
          className="send-button"
          disabled={waiting || recording || !message.trim()}
          aria-label="Send message"
          title="Send"
        >
          {waiting ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
        </button>
      </form>
    </aside>
  );
}
