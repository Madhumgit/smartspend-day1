import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import EnvelopeAssistant from "./EnvelopeAssistant.jsx";
import { createCategory, getEnvelopes, getMonth, listen, readText, removeEntry, saveEntry } from "./entries";

const today = () => {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const dateFromParts = (year, month, day) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const monthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const prompts = [
  "Let's see where we're going to spend.",
  "What are you planning for this day?",
  "A little plan today makes tomorrow easier.",
  "What's on your spending list?",
  "Tell us what this day has in store.",
];

function formatAmount(amount) {
  const value = Number(amount);
  if (value >= 100000) {
    return `₹${new Intl.NumberFormat("en-IN", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value)}`;
  }
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(value)}`;
}

function monthLabel(date) {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(date);
}

export default function Expenses({ onLogout }) {
  const [cats, setCats] = useState([]);
  const [envelopes, setEnvelopes] = useState([]);
  const [items, setItems] = useState([]);
  const [month, setMonth] = useState(() => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [planText, setPlanText] = useState("");
  const [inputMethod, setInputMethod] = useState("text");
  const [listening, setListening] = useState(false);
  const [prompt, setPrompt] = useState(prompts[0]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const inputRef = useRef(null);

  const load = async (targetMonth = monthKey(month)) => {
    const [categories, calendar, categoryEnvelopes] = await Promise.all([
      api("/categories/"),
      getMonth(targetMonth),
      getEnvelopes(),
    ]);
    setCats(categories);
    setEnvelopes(categoryEnvelopes);
    setItems(Object.values(calendar).flatMap((day) => day.entries));
  };
  useEffect(() => { load().catch((err) => setError(err.message)); }, [month]);

  const calendarDays = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    return Array.from({ length: cellCount }, (_, index) => {
      const dayNumber = index - firstWeekday + 1;
      if (dayNumber < 1 || dayNumber > daysInMonth) return null;
      return dateFromParts(year, monthIndex, dayNumber);
    });
  }, [month]);

  const itemsByDate = useMemo(() => items.reduce((grouped, item) => {
    (grouped[item.date] ||= []).push(item);
    return grouped;
  }, {}), [items]);
  const selectedItems = itemsByDate[selectedDate] || [];
  const selectedDateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${selectedDate}T12:00:00`));

  function openPlan(date) {
    setSelectedDate(date);
    setPlanText("");
    setInputMethod("text");
    setError("");
    setPrompt(prompts[Math.floor(Math.random() * prompts.length)]);
    setDialogOpen(true);
  }

  useEffect(() => {
    if (!dialogOpen) return undefined;
    inputRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setDialogOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dialogOpen]);

  function moveMonth(offset) {
    const nextMonth = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    const selectedDay = Number(selectedDate.slice(-2));
    const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    setMonth(nextMonth);
    setSelectedDate(dateFromParts(
      nextMonth.getFullYear(),
      nextMonth.getMonth(),
      Math.min(selectedDay, lastDay),
    ));
  }

  async function savePlan(event) {
    event.preventDefault();
    try {
      const draft = await readText(planText);
      if (!draft.amount) throw new Error("Add an amount, like “rent with 15k”.");
      if (!draft.category_name) {
        throw new Error("Add a category, like rent, food, or travel.");
      }
      let category = cats.find((item) =>
        item.id === draft.category || item.name.toLowerCase() === draft.category_name.toLowerCase()
      );
      if (!category) {
        category = await createCategory(draft.category_name);
        setCats((current) => [...current, category]);
      }
      await saveEntry({
        ...draft,
        category: category.id,
        date: selectedDate,
        description: planText.trim().slice(0, 200),
      }, inputMethod);
      await load();
      setDialogOpen(false);
      setPlanText("");
      setError("");
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err.message);
    }
  }

  async function startVoiceInput() {
    setListening(true);
    setError("");
    try {
      const transcript = await listen();
      setPlanText(transcript);
      setInputMethod("voice");
    } catch (err) {
      setError(err.message);
    } finally {
      setListening(false);
    }
  }

  async function deletePlan(id) {
    if (!window.confirm("Remove this plan from your calendar?")) return;
    try {
      await removeEntry(id);
      await load();
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="screen planner-screen">
      <header className="planner-header">
        <div><span className="eyebrow">SMARTSPEND</span><h1>Your spending calendar</h1></div>
        <button className="link" onClick={onLogout}>Log out</button>
      </header>

      <div className="planner-layout">
        <section className="calendar-card" aria-label="Spending calendar">
          <div className="calendar-heading">
            <div>
              <span className="calendar-kicker">PLAN A LITTLE. FEEL IN CONTROL.</span>
              <h2>{monthLabel(month)}</h2>
            </div>
            <div className="month-controls">
              <button aria-label="Previous month" onClick={() => moveMonth(-1)}>‹</button>
              <button aria-label="Next month" onClick={() => moveMonth(1)}>›</button>
            </div>
          </div>

          <div className="calendar-grid calendar-weekdays" aria-hidden="true">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="calendar-grid calendar-dates">
            {calendarDays.map((date, index) => {
              if (!date) return <span className="calendar-empty" key={`empty-${index}`} />;
              const dateItems = itemsByDate[date] || [];
              const total = dateItems.reduce((sum, item) => sum + Number(item.amount), 0);
              const day = Number(date.slice(-2));
              return (
                <button
                  className={`calendar-day${date === selectedDate ? " is-selected" : ""}${date === today() ? " is-today" : ""}${dateItems.length ? " has-plans" : ""}`}
                  key={date}
                  aria-label={`${date}, ${dateItems.length ? `${dateItems.length} saved plans` : "no saved plans"}`}
                  aria-pressed={date === selectedDate}
                  onClick={() => openPlan(date)}
                >
                  <span className="day-number">{day}</span>
                  {dateItems.length > 0 && (
                    <span className="calendar-plan">
                      <strong>{formatAmount(total)}</strong>
                      <small>{dateItems.length === 1 ? dateItems[0].category_name : `${dateItems.length} plans`}</small>
                    </span>
                  )}
                  {dateItems.length === 0 && <span className="day-hint">+</span>}
                </button>
              );
            })}
          </div>
          <p className="calendar-hint"><span aria-hidden="true">✦</span> Tap any date to add a spending plan</p>
        </section>

        <aside className="day-panel">
          <div className="day-panel-top">
            <span className="eyebrow">YOUR PLAN</span>
            <h2>{selectedDateLabel}</h2>
            <p>Small plans make money feel simpler.</p>
            <button className="primary plan-button" onClick={() => openPlan(selectedDate)}>
              <span aria-hidden="true">＋</span> Add a plan
            </button>
          </div>
          <div className="day-items">
            <h3>On this day</h3>
            {selectedItems.length === 0 ? (
              <p className="empty-day">Nothing planned yet.<br />Tap a date and let's make a plan.</p>
            ) : (
              <ul>
                {selectedItems.map((item) => (
                  <li key={item.id}>
                    <span className="item-mark" aria-hidden="true">₹</span>
                    <span className="day-item-name">{item.category_name}<small>{item.type === "income" ? "Income" : "Planned expense"}</small></span>
                    <strong>{formatAmount(item.amount)}</strong>
                    <button
                      className="remove-plan-button"
                      aria-label={`Remove ${item.category_name} plan`}
                      onClick={() => deletePlan(item.id)}
                    >×</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="monthly-total">
            <span>Planned this month</span>
            <strong>{formatAmount(items
              .filter((item) =>
                item.type === "expense"
                && item.date.startsWith(dateFromParts(month.getFullYear(), month.getMonth(), 1).slice(0, 7))
              )
              .reduce((sum, item) => sum + Number(item.amount), 0))}</strong>
          </div>
        </aside>
      </div>

      <EnvelopeAssistant envelopes={envelopes} onSaved={load} />

      {error && !dialogOpen && <p className="error planner-error" role="alert">{error}</p>}
      {saved && <div className="toast" role="status">Plan saved to your calendar!</div>}

      {dialogOpen && (
        <div className="plan-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialogOpen(false);
        }}>
          <section className="plan-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-title">
            <button className="dialog-close" aria-label="Close" onClick={() => setDialogOpen(false)}>×</button>
            <span className="dialog-spark" aria-hidden="true">✦</span>
            <span className="eyebrow">A THOUGHT FOR {selectedDateLabel.toUpperCase()}</span>
            <h2 id="plan-title">{prompt}</h2>
            <p className="dialog-help">Write it naturally — like <strong>“rent with 15k”</strong></p>
            <form className="plan-form" onSubmit={savePlan}>
              <div className="plan-input-row">
                <input
                  ref={inputRef}
                  aria-label="Spending plan"
                  placeholder="e.g. rent with 15k"
                  value={planText}
                  onChange={(event) => {
                    setPlanText(event.target.value);
                    setInputMethod("text");
                    setError("");
                  }}
                  maxLength={120}
                  required
                />
                <button
                  className={`voice-button${listening ? " is-listening" : ""}`}
                  type="button"
                  onClick={startVoiceInput}
                  disabled={listening}
                  aria-label={listening ? "Listening" : "Speak your plan"}
                  aria-pressed={listening}
                >{listening ? "…" : "🎙"}</button>
              </div>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="primary">Add to this date <span aria-hidden="true">→</span></button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
