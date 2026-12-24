import { useState } from "react";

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

function Buddy() {
  return (
    <span className="envelope-buddy" aria-hidden="true">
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

export default function EnvelopeAssistant({ envelopes = [] }) {
  const [openedId, setOpenedId] = useState(null);
  const [entrance, setEntrance] = useState("jump");
  const opened = envelopes.find((envelope) => envelope.id === openedId);

  function toggleEnvelope(id) {
    setOpenedId((current) => current === id ? null : id);
    setEntrance(entrances[Math.floor(Math.random() * entrances.length)]);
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
                {isOpen && <Buddy />}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="envelope-empty">Your category envelopes will show up here.</p>
      )}
      <p className="buddy-message" aria-live="polite">
        {opened
          ? `Hi! You’ve spent ${formatAmount(opened.spent)} on ${opened.name} this month. ${opened.budget ? `${formatAmount(opened.remaining)} remains in this envelope.` : "Set a budget any time to track what remains."}`
          : "I’m your money buddy. Open an envelope and I’ll share its spending summary."}
        <span> Smart chat is coming later.</span>
      </p>
    </section>
  );
}
