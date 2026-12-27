import { useState } from "react";
import TomCat from "./TomCat.jsx";
import { LANGUAGES, useAssistant } from "./AssistantContext.jsx";
import { CloseIcon, MicIcon, ReplayIcon, SendIcon, StopIcon } from "./icons.jsx";
import { money, paymentLabel, prettyDate, todayISO } from "./format.js";

const PAYMENT_OPTIONS = [
  { value: "", label: "Not specified" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "netbanking", label: "Net banking" },
  { value: "wallet", label: "Wallet" },
  { value: "other", label: "Other" },
];

const SOURCE_LABEL = {
  sarvam: "Sarvam AI",
  "sarvam+validation": "Sarvam AI + validated",
  rules: "SmartSpend rules",
  calculator: "Deterministic math",
};

function DraftCard({ draft, categories, error, saving, onUpdate, onSave, onDiscard }) {
  const [editing, setEditing] = useState(false);
  const selected = categories.find((c) => c.id === draft.category) || null;
  const displayName = selected ? selected.name : draft.category_name || "";
  return (
    <article className={`mp-draft is-${draft.type}`}>
      <div className="mp-draft-top">
        <span className={`mp-draft-kind is-${draft.type}`}>{draft.type === "income" ? "Income" : "Expense"}</span>
        <strong>{money(draft.amount || 0)}</strong>
        <span className="mp-draft-cat">{displayName || "Uncategorised"}</span>
      </div>
      <p className="mp-draft-meta">
        {prettyDate(draft.date || todayISO())}
        {draft.payment_method ? ` · ${paymentLabel(draft.payment_method)}` : " · payment not set"}
        {draft.description ? ` · ${draft.description}` : ""}
      </p>
      {editing && (
        <div className="mp-draft-edit">
          <label>
            Amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={draft.amount ?? ""}
              onChange={(e) => onUpdate(draft.key, { amount: e.target.value })}
            />
          </label>
          <label>
            Type
            <select value={draft.type} onChange={(e) => onUpdate(draft.key, { type: e.target.value })}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
          <label>
            Category
            <select
              value={draft.category || ""}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                const found = categories.find((c) => c.id === id);
                if (id) onUpdate(draft.key, { category: id, category_name: found ? found.name : draft.category_name });
                else onUpdate(draft.key, { category: null, category_name: draft.category ? "" : draft.category_name || "" });
              }}
            >
              <option value="">＋ New category…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {!draft.category && (
            <label>
              New category name
              <input
                value={draft.category_name || ""}
                maxLength={40}
                placeholder="e.g. Pet Care"
                onChange={(e) => onUpdate(draft.key, { category_name: e.target.value })}
              />
            </label>
          )}
          <label>
            Date
            <input type="date" value={draft.date || todayISO()} onChange={(e) => onUpdate(draft.key, { date: e.target.value })} />
          </label>
          <label>
            Payment
            <select value={draft.payment_method || ""} onChange={(e) => onUpdate(draft.key, { payment_method: e.target.value })}>
              {PAYMENT_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="is-wide">
            Note
            <input
              value={draft.description || ""}
              maxLength={200}
              onChange={(e) => onUpdate(draft.key, { description: e.target.value })}
            />
          </label>
        </div>
      )}
      {error && (
        <p className="mp-draft-error" role="alert">
          {error}
        </p>
      )}
      <div className="mp-draft-actions">
        <button type="button" className="mp-draft-save" disabled={saving} onClick={() => onSave(draft)}>
          {saving ? "Saving…" : "Confirm & save"}
        </button>
        <button type="button" className="mp-draft-edit-btn" onClick={() => setEditing((v) => !v)}>
          {editing ? "Done editing" : "Edit"}
        </button>
        <button type="button" className="mp-draft-discard" disabled={saving} onClick={() => onDiscard(draft.key)}>
          Discard
        </button>
      </div>
    </article>
  );
}

export default function MascotWidget() {
  const a = useAssistant();
  const {
    open,
    collapse,
    openPanel,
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
    recording,
    seconds,
    micPending,
    voice,
    language,
    setLanguage,
    input,
    setInput,
    submitText,
    startVoice,
    stopRecording,
    stopSpeaking,
    repeat,
    cancelRequest,
    react,
    saveDraft,
    discardDraft,
    updateDraft,
    categories,
    navigateTo,
    undoId,
    pendingQuestion,
    undoLastEntry,
  } = a;

  const listening = phase === "listening";
  const thinking = phase === "thinking";
  const celebrating = phase === "celebrating";
  const mood = celebrating ? "celebration" : captionKind === "error" ? "error" : emotion;
  const kikoMood = {
    happy: "happy",
    excited: "happy",
    celebration: "happy",
    worried: "worried",
    sad: "worried",
    error: "shocked",
    idle: "idle",
    think: "think",
    listen: "listen",
  }[mood] || "idle";
  const activeGesture = celebrating ? "jump" : listening ? "idle" : gesture;
  const phaseTitle = {
    listening: micPending ? "Asking for mic…" : "Listening",
    thinking: "Thinking",
    speaking: "Speaking",
    celebrating: "Celebrating",
    error: "Needs attention",
    idle: "Ready",
  }[phase];
  const phaseTag = {
    listening: micPending ? "Asking for microphone permission…" : `Listening… speak now (${seconds}s of 20s)`,
    thinking: "Thinking about your money…",
    speaking: "Speaking — tap Stop or just talk to interrupt",
    celebrating: "Nice work!",
    error: "Something needs a look",
    idle: "Ready — speak or type below",
  }[phase];

  const onSubmit = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    submitText(text);
  };

  return (
    <div className={`mascot-widget phase-${phase}${open ? " is-open" : ""}`}>
      {open && (
        <section className="mascot-panel" role="dialog" aria-label="Money Buddy voice assistant" tabIndex={-1}>
          <header className="mp-head">
            <div className="mp-identity">
              <span className="mp-avatar" aria-hidden="true">
                <TomCat emotion={kikoMood} gesture="idle" talking={speaking} listening={recording} mouth={speaking ? mouth : 0} className="tomcat-avatar" />
              </span>
              <div className="mp-identity-text">
                <span className="eyebrow">Money Buddy</span>
                <strong>{phaseTitle}{recording ? ` · ${seconds}s` : ""}</strong>
              </div>
            </div>
            <div className="mp-head-actions">
              <span
                className={`mp-voice-chip${voice.ready ? " is-ready" : ""}`}
                title={
                  voice.ready
                    ? `Speech in: ${voice.stt_model || "saaras"} · Speech out: ${voice.tts_model || "bulbul"}`
                    : "Add SARVAM_API_KEY to backend/.env (not backend/.env.example) and restart Django to enable voice"
                }
              >
                <i aria-hidden="true" />
                {voice.ready === null ? "Voice…" : voice.ready ? "Voice on" : "Text only"}
              </span>
              <select
                className="mp-lang"
                aria-label="Voice language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
              <button type="button" className="icon-btn mp-close" onClick={collapse} aria-label="Minimise Money Buddy">
                <CloseIcon width={18} height={18} />
              </button>
            </div>
          </header>

          <div className="mp-body">
            <div className={`mp-stage is-${phase}`}>
              <div className="mp-glow" aria-hidden="true" />
              {listening && (
                <div className="mp-rings" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <div className="mp-character">
                <TomCat
                  emotion={kikoMood}
                  gesture={activeGesture}
                  talking={speaking}
                  listening={listening}
                  mouth={speaking ? mouth : 0}
                />
              </div>
              {thinking && (
                <div className="mp-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <span className="mp-state-tag">
                <i aria-hidden="true" />
                {phaseTag}
              </span>
            </div>

            <div className="mp-caption" aria-live="polite" aria-atomic="true">
              {lastHeard && (
                <p className="mp-heard">
                  <span>You said</span>
                  {lastHeard}
                </p>
              )}
              <p key={`${captionKind}-${caption}`} className={`mp-speech is-${captionKind}`}>
                {caption}
              </p>
              {notice && (
                <p className="mp-notice" role="status">
                  {notice}
                </p>
              )}
              {captionKind === "reply" && (generatedBy || sources.length > 0) && (
                <div className="mp-meta">
                  {generatedBy && <span className="mp-chip is-accent">{SOURCE_LABEL[generatedBy] || generatedBy}</span>}
                  {sources.slice(0, 3).map((source) => (
                    <span
                      className="mp-chip"
                      key={`${source.source_type}-${source.title}`}
                      title={source.source_type === "knowledge" ? "From the money guide (RAG)" : "From your own records (RAG)"}
                    >
                      {source.title}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {drafts.length > 0 && (
              <div className="mp-drafts">
                <p className="mp-section-label">Draft{drafts.length > 1 ? "s" : ""} — nothing is saved until you confirm</p>
                {drafts.map((draft) => (
                  <DraftCard
                    key={draft.key}
                    draft={draft}
                    categories={categories}
                    error={draftErrors[draft.key]}
                    saving={savingDraft === draft.key}
                    onUpdate={updateDraft}
                    onSave={saveDraft}
                    onDiscard={discardDraft}
                  />
                ))}
              </div>
            )}

            {history.length > 0 && (
              <details className="mp-history">
                <summary>Recent exchanges ({history.length})</summary>
                <ul>
                  {history.map((item) => (
                    <li key={item.id}>
                      <div>
                        <span>You</span>
                        {item.heard || "(voice)"}
                      </div>
                      <div>
                        <span>Buddy</span>
                        {item.speech}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <footer className="mp-foot">
            <div className="mp-controls">
              <button
                type="button"
                className={`mp-mic${recording ? " is-recording" : ""}${listening && !recording ? " is-pending" : ""}`}
                onClick={recording ? stopRecording : startVoice}
                disabled={micPending}
                aria-label={recording ? "Stop recording and send" : "Speak to Money Buddy"}
              >
                {micPending ? <span className="spinner" /> : recording ? <StopIcon /> : <MicIcon />}
                <span>{micPending ? "Allow mic…" : recording ? `Send · ${seconds}s` : "Speak"}</span>
              </button>
              {busy ? (
                <button type="button" className="mp-ctl" onClick={cancelRequest}>
                  <StopIcon size={12} />
                  Cancel
                </button>
              ) : speaking ? (
                <button type="button" className="mp-ctl" onClick={stopSpeaking}>
                  <StopIcon size={12} />
                  Stop
                </button>
              ) : null}
              <button type="button" className="mp-ctl" onClick={repeat} disabled={!lastTurn}>
                <ReplayIcon />
                Repeat
              </button>
              {drafts.length > 0 && (
                <button
                  type="button"
                  className="mp-ctl mp-ctl-quiet"
                  onClick={() => {
                    drafts.forEach((d) => discardDraft(d.key));
                    react("happy", "nod", "Drafts discarded. Nothing was saved.", "info");
                  }}
                >
                  Discard all
                </button>
              )}
              {undoId && (
                <button
                  type="button"
                  className="mp-ctl mp-ctl-quiet"
                  onClick={undoLastEntry}
                >
                  Undo
                </button>
              )}
            </div>
            <form className="mp-form" onSubmit={onSubmit}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Or type: '500 on food via UPI'"
                aria-label="Type a message for Money Buddy"
                maxLength={400}
                autoComplete="off"
              />
              <button type="submit" className="mp-send" disabled={busy || !input.trim()} aria-label="Send message">
                <SendIcon />
              </button>
            </form>
            <p className="mp-footnote">Recordings are transcribed on the server and never stored. Educational guidance only.</p>
          </footer>
        </section>
      )}

      <button
        type="button"
        className={`mascot-fab${open ? " is-hidden" : ""}${speaking ? " is-speaking" : ""}${recording ? " is-listening" : ""}${busy ? " is-thinking" : ""}`}
        onClick={openPanel}
        aria-label="Open Money Buddy assistant"
        aria-expanded={open}
      >
        <span className="fab-ring" aria-hidden="true" />
        <span className="fab-mascot" aria-hidden="true">
          <TomCat emotion={kikoMood} gesture="idle" talking={speaking} listening={recording} mouth={speaking ? mouth : 0} className="tomcat-fab" />
        </span>
        {recording && (
          <span className="fab-badge is-rec" aria-hidden="true">
            <i />
          </span>
        )}
        {busy && !recording && (
          <span className="fab-badge is-think" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </button>
    </div>
  );
}
