import { useRef, useState } from "react";
import { saveEntry, talkToCharacter } from "./entries";

const colors = ["#F59E0B", "#38BDF8", "#F472B6", "#A78BFA", "#34D399", "#FB7185", "#22D3EE"];
const entrances = ["jump", "peek", "walk"];

function formatAmount(amount) {
  const value = Number(amount || 0);
  return `₹${new Intl.NumberFormat("en-IN", {
    notation: value >= 100000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value)}`;
}

function statusLabel(envelope) {
  if (envelope.status === "over") return "Over your limit";
  if (envelope.status === "low") return "Getting close";
  if (envelope.status === "ok") return "On track";
  return "No limit set";
}

function categoryColor(envelope, index) {
  if (/^#[0-9a-f]{6}$/i.test(envelope.color) && envelope.color.toLowerCase() !== "#d4af37") {
    return envelope.color;
  }
  return colors[index % colors.length];
}

function Buddy({ emotion, gesture }) {
  return (
    <span className={`envelope-buddy emotion-${emotion} gesture-${gesture}`} aria-hidden="true">
      <span className="buddy-leg buddy-leg-left" />
      <span className="buddy-leg buddy-leg-right" />
      <span className="buddy-body">
        <span className="buddy-arm buddy-arm-left" />
        <span className="buddy-arm buddy-arm-right" />
        <span className="buddy-badge">₹</span>
      </span>
      <span className="buddy-head">
        <span className="buddy-eye buddy-eye-left" />
        <span className="buddy-eye buddy-eye-right" />
        <span className="buddy-smile" />
      </span>
    </span>
  );
}

export default function EnvelopeAssistant({ envelopes = [], onSaved }) {
  const [openedId, setOpenedId] = useState(null);
  const [entrance, setEntrance] = useState("jump");
  const [emotion, setEmotion] = useState("happy");
  const [gesture, setGesture] = useState("wave");
  const [speech, setSpeech] = useState("I’m your money buddy. Open an envelope and I’ll share its spending summary.");
  const [drafts, setDrafts] = useState([]);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const requestId = useRef(0);
  const opened = envelopes.find((envelope) => envelope.id === openedId);

  async function askCharacter(category, text) {
    const currentRequest = ++requestId.current;
    setWaiting(true);
    try {
      const response = await talkToCharacter(category, text);
      if (currentRequest !== requestId.current) return;
      setSpeech(response.speech);
      setEmotion(response.emotion);
      setGesture(response.gesture);
      setDrafts(response.drafts || []);
    } catch (error) {
      if (currentRequest === requestId.current) setSpeech(error.message);
    } finally {
      if (currentRequest === requestId.current) setWaiting(false);
    }
  }

  function toggleEnvelope(id) {
    if (openedId === id) {
      requestId.current += 1;
      setOpenedId(null);
      setDrafts([]);
      setMessage("");
      setSpeech("Open an envelope and I’ll share its spending summary.");
      setWaiting(false);
      return;
    }
    setOpenedId(id);
    setDrafts([]);
    setMessage("");
    setSpeech("Let me check this envelope…");
    setEntrance(entrances[Math.floor(Math.random() * entrances.length)]);
    setEmotion("happy");
    setGesture("wave");
    askCharacter(id, "");
  }

  async function sendMessage(event) {
    event.preventDefault();
    const text = message.trim();
    if (!text || !openedId || waiting) return;
    setMessage("");
    setDrafts([]);
    await askCharacter(openedId, text);
  }

  async function saveDraft(draft) {
    setWaiting(true);
    try {
      await saveEntry(draft, "text");
      setDrafts([]);
      setSpeech("Saved! I’ve added it to your calendar.");
      setGesture("jump");
      await onSaved?.();
    } catch (error) {
      setSpeech(error.message);
    } finally {
      setWaiting(false);
    }
  }

  return (
    <section className="envelope-section" aria-label="Category spending envelopes">
      <header className="envelope-section-heading">
        <div>
          <span className="eyebrow">YOUR MONEY, SORTED</span>
          <h2>Category envelopes</h2>
        </div>
        <span>{envelopes.length} categories</span>
      </header>
      <p className="envelope-intro">Open one to see how it’s doing this month.</p>
      {envelopes.length ? (
        <div className="envelope-grid">
          {envelopes.map((envelope, index) => {
            const isOpen = envelope.id === openedId;
            const accent = categoryColor(envelope, index);
            return (
              <button
                className={`category-envelope${isOpen ? ` is-open entrance-${entrance}` : ""}`}
                style={{ "--envelope-color": accent }}
                key={envelope.id}
                aria-expanded={isOpen}
                aria-label={`${isOpen ? "Close" : "Open"} ${envelope.name} envelope`}
                onClick={() => toggleEnvelope(envelope.id)}
              >
                <span className="envelope-caption">
                  <strong>{envelope.name}</strong>
                  <small>{statusLabel(envelope)}</small>
                </span>
                <span className="envelope-pocket">
                  <span className="envelope-letter">
                    <strong>{formatAmount(envelope.spent)}</strong>
                    <small>spent this month</small>
                    {envelope.budget && (
                      <span className="envelope-remaining">
                        {Number(envelope.remaining) < 0
                          ? `${formatAmount(Math.abs(Number(envelope.remaining)))} over`
                          : `${formatAmount(envelope.remaining)} left`}
                      </span>
                    )}
                  </span>
                  <span className="envelope-flap" />
                  <span className="envelope-front"><span>✦</span></span>
                </span>
                {isOpen && <Buddy emotion={emotion} gesture={gesture} />}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="envelope-empty">Your category envelopes will show up here.</p>
      )}
      <p className={`buddy-message emotion-${emotion}`} aria-live="polite">{speech}</p>
      {drafts.map((draft, index) => (
        <div className="character-draft" key={`${draft.category}-${draft.amount}-${index}`}>
          <span><strong>{formatAmount(draft.amount)}</strong> for {draft.category_name}</span>
          <button className="primary" disabled={waiting} onClick={() => saveDraft(draft)}>Save draft</button>
        </div>
      ))}
      <form className="buddy-chat-form" onSubmit={sendMessage}>
        <input
          aria-label="Message your money buddy"
          placeholder={opened ? `Ask about ${opened.name} or tell me a plan…` : "Open an envelope to chat"}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={300}
          disabled={!openedId || waiting}
        />
        <button className="primary" disabled={!openedId || waiting || !message.trim()}>
          {waiting ? "…" : "Send"}
        </button>
      </form>
    </section>
  );
}
