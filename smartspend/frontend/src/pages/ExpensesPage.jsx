import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCategories, getMonth, removeEntry, saveEntry, updateEntry } from "../entries";
import { useAssistant } from "../AssistantContext.jsx";
import {
  addDaysISO,
  compactMoney,
  isoMonthOf,
  money,
  monthTitle,
  paymentLabel,
  prettyDate,
  shiftMonth,
  todayISO,
  weekStartISO,
} from "../format.js";
import { Field, Spinner, Toast, useDataRefresh, useToast } from "../ui.jsx";
import { MicIcon, SendIcon, SparkIcon, StopIcon, WalletIcon } from "../icons.jsx";

const PAYMENT_OPTIONS = [
  { value: "", label: "Not specified" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "netbanking", label: "Net banking" },
  { value: "wallet", label: "Wallet" },
  { value: "other", label: "Other" },
];

const CALC_EXAMPLES = [
  "5000 minus 1200",
  "18% of 2500",
  "increase 2000 by 15%",
  "EMI for 100000 at 10% for 12 months",
  "Can I afford 20000?",
  "Save 5000 every month for a year",
];

const FOLLOW_UPS = ["Now add 500", "Reduce by 10%", "What if I save this every month?"];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function weekdayShort(iso) {
  return new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(new Date(`${iso}T12:00:00`));
}

function monthCells(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let day = 1; day <= total; day += 1) cells.push(`${monthKey}-${String(day).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** Deterministic "unusually high spending" flag: far above both the mean and median active day. */
function findHighDays(calendar, dates) {
  const values = dates.map((date) => Number(calendar[date]?.expense || 0)).filter((value) => value > 0);
  const high = new Set();
  if (values.length < 3) return high;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const threshold = Math.max(average * 2, median * 3);
  if (threshold <= 0) return high;
  dates.forEach((date) => {
    const value = Number(calendar[date]?.expense || 0);
    if (value >= threshold && value > 500) high.add(date);
  });
  return high;
}

function emptyForm(date = todayISO()) {
  return {
    amount: "",
    type: "expense",
    category: "",
    category_name: "",
    description: "",
    date,
    payment_method: "",
  };
}

function CalcResult({ result }) {
  if (!result) return null;
  const { kind } = result;
  const afford = result.afford;
  const emi = result.emi;
  const projection = result.projection;
  const verdictText = afford?.verdict === "yes" ? "Yes, affordable" : afford?.verdict === "budget" ? "Fits balance, over budget" : "Not affordable yet";
  return (
    <div className={`calc-result is-${kind}${afford ? ` is-${afford.verdict}` : ""}`}>
      <div className="calc-headline">
        <strong>{kind === "afford" && afford ? money(afford.amount) : result.display || (result.value ? money(result.value) : "—")}</strong>
        <span>{result.expression}</span>
      </div>
      {kind === "afford" && afford ? (
        <dl className="calc-facts">
          <div>
            <dt>Verdict</dt>
            <dd className={`verdict is-${afford.verdict}`}>{verdictText}</dd>
          </div>
          <div>
            <dt>Recorded balance</dt>
            <dd>{money(afford.balance)}</dd>
          </div>
          <div>
            <dt>After this purchase</dt>
            <dd>{money(afford.balance_after)}</dd>
          </div>
          {afford.budget_remaining !== null && afford.budget_remaining !== undefined ? (
            <div>
              <dt>Budget left this month</dt>
              <dd>{money(afford.budget_remaining)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {kind === "emi" && emi ? (
        <dl className="calc-facts">
          <div>
            <dt>Monthly EMI</dt>
            <dd>{money(emi.emi)}</dd>
          </div>
          <div>
            <dt>Loan</dt>
            <dd>{money(emi.principal)} · {Number(emi.annual_rate)}% · {emi.months} mo</dd>
          </div>
          <div>
            <dt>Total repayment</dt>
            <dd>{money(emi.total_payment)}</dd>
          </div>
          <div>
            <dt>Total interest</dt>
            <dd>{money(emi.total_interest)}</dd>
          </div>
        </dl>
      ) : null}
      {kind === "projection" && projection ? (
        <dl className="calc-facts">
          <div>
            <dt>Regular amount</dt>
            <dd>{money(projection.rate)} / {projection.frequency}</dd>
          </div>
          <div>
            <dt>Period</dt>
            <dd>{projection.duration_label}</dd>
          </div>
          <div>
            <dt>Projected {projection.verb === "save" ? "savings" : "spending"}</dt>
            <dd>{money(projection.result)}</dd>
          </div>
        </dl>
      ) : null}
      {kind === "followup" ? <p className="calc-followup">Applied on top of your previous result in this session.</p> : null}
    </div>
  );
}

export default function ExpensesPage() {
  const assistant = useAssistant();
  const { toast, show: showToast } = useToast();
  const today = todayISO();

  // ---- calendar state -------------------------------------------------------
  const [view, setView] = useState("month");
  const [month, setMonth] = useState(() => isoMonthOf(today));
  const [weekAnchor, setWeekAnchor] = useState(today);
  const [selectedDate, setSelectedDate] = useState(today);
  const [calendar, setCalendar] = useState({});
  const [calLoading, setCalLoading] = useState(true);
  const [calError, setCalError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [categories, setCategories] = useState([]);
  const [filterType, setFilterType] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");

  // ---- add entry state ------------------------------------------------------
  const [addMode, setAddMode] = useState("text");
  const [quickText, setQuickText] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const [draftError, setDraftError] = useState("");
  const [draftSaving, setDraftSaving] = useState(false);
  const [form, setForm] = useState(() => emptyForm(today));
  const [formError, setFormError] = useState("");
  const [formSaving, setFormSaving] = useState(false);
  const addRef = useRef(null);
  const amountRef = useRef(null);

  // ---- day detail edit state --------------------------------------------------
  const [editId, setEditId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [deleteId, setDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // ---- calculator state -------------------------------------------------------
  const [calc, setCalc] = useState({ result: null, speech: "", error: "", history: [], busy: false, input: "" });

  useEffect(() => {
    assistant.setMonthContext(month);
  }, [assistant.setMonthContext, month]);

  const loadCategories = useCallback(() => {
    getCategories()
      .then((list) => setCategories(list || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useDataRefresh(
    useCallback(() => {
      setRefreshTick((tick) => tick + 1);
      loadCategories();
    }, [loadCategories]),
  );

  const notify = () => window.dispatchEvent(new CustomEvent("smartspend:refresh"));

  const activeCategories = useMemo(() => categories.filter((cat) => cat.is_active), [categories]);
  const catMap = useMemo(() => Object.fromEntries(categories.map((cat) => [cat.id, cat])), [categories]);

  // ---- calendar loading -------------------------------------------------------
  const weekStart = weekStartISO(weekAnchor);
  const weekEnd = addDaysISO(weekStart, 6);
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i)), [weekStart]);
  const monthDates = useMemo(() => monthCells(month).filter(Boolean), [month]);

  useEffect(() => {
    let cancelled = false;
    setCalLoading(true);
    setCalError("");
    const run = async () => {
      try {
        let merged = {};
        if (view === "month") {
          merged = (await getMonth(month)) || {};
        } else {
          const months = [...new Set([isoMonthOf(weekStart), isoMonthOf(weekEnd)])];
          const parts = await Promise.all(months.map((key) => getMonth(key)));
          parts.forEach((part) => {
            merged = { ...merged, ...(part || {}) };
          });
        }
        if (!cancelled) setCalendar(merged);
      } catch (err) {
        if (!cancelled) setCalError(err.message || "Could not load the calendar.");
      } finally {
        if (!cancelled) setCalLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [view, month, weekStart, weekEnd, refreshTick]);

  // ---- filtering ----------------------------------------------------------------
  const matchesFilter = useCallback(
    (entry) =>
      (filterType === "all" || entry.type === filterType) &&
      (filterCategory === "all" || String(entry.category) === filterCategory),
    [filterType, filterCategory],
  );

  const entriesFor = useCallback(
    (date) => (calendar[date]?.entries || []).filter(matchesFilter),
    [calendar, matchesFilter],
  );

  const totalsFor = useCallback(
    (date) => {
      let income = 0;
      let expense = 0;
      const entries = entriesFor(date);
      entries.forEach((entry) => {
        if (entry.type === "income") income += Number(entry.amount);
        else expense += Number(entry.amount);
      });
      return { income, expense, net: income - expense, count: entries.length };
    },
    [entriesFor],
  );

  const highDays = useMemo(
    () => findHighDays(calendar, view === "month" ? monthDates : weekDates),
    [calendar, view, monthDates, weekDates],
  );

  const entriesForDay = useCallback(
    (date) => entriesFor(date).slice().sort((a, b) => b.id - a.id),
    [entriesFor],
  );

  // ---- navigation ---------------------------------------------------------------
  const goPrev = () => {
    if (view === "month") {
      const next = shiftMonth(month, -1);
      setMonth(next);
      setSelectedDate(`${next}-01`);
    } else {
      const next = addDaysISO(weekStart, -7);
      setWeekAnchor(next);
      setSelectedDate(next);
    }
    setEditId(null);
    setDeleteId(null);
  };
  const goNext = () => {
    if (view === "month") {
      const next = shiftMonth(month, 1);
      setMonth(next);
      setSelectedDate(`${next}-01`);
    } else {
      const next = addDaysISO(weekStart, 7);
      setWeekAnchor(next);
      setSelectedDate(next);
    }
    setEditId(null);
    setDeleteId(null);
  };
  const goToday = () => {
    setMonth(isoMonthOf(today));
    setWeekAnchor(today);
    setSelectedDate(today);
    setEditId(null);
    setDeleteId(null);
  };
  const switchView = (next) => {
    if (next === view) return;
    setView(next);
    if (next === "week") setWeekAnchor(selectedDate);
    else setMonth(isoMonthOf(selectedDate));
    setEditId(null);
    setDeleteId(null);
  };
  const selectDate = (date) => {
    setSelectedDate(date);
    setEditId(null);
    setDeleteId(null);
  };

  // ---- quick add (natural language -> draft -> confirm) --------------------------
  const submitQuick = async (e) => {
    e.preventDefault();
    const text = quickText.trim();
    if (!text) return;
    setQuickBusy(true);
    setDraftError("");
    setDraft(null);
    try {
      const res = await assistant.askFromPage(text, { voice: false, page: "expenses" });
      if (!res) return;
      if (res.intent === "add_transaction") {
        const first = (res.drafts || [])[0];
        if (first) {
          setDraft({
            amount: first.amount || "",
            type: first.type || "expense",
            category: first.category || "",
            category_name: first.category_name || "",
            description: first.description || "",
            date: first.date || today,
            payment_method: first.payment_method || "",
            confidence: first.confidence || "medium",
            source: first.source || "rules",
            speech: res.speech || "",
          });
          setQuickText("");
        } else {
          setDraftError(res.speech || "I couldn't find an amount in that sentence.");
        }
      } else {
        setDraftError(res.speech || "That didn't look like an expense. Try '500 on food via UPI'.");
      }
    } catch (err) {
      if (!err || err.name !== "AbortError") setDraftError((err && err.message) || "Could not prepare a draft.");
    } finally {
      setQuickBusy(false);
    }
  };

  const updateDraft = (patch) =>
    setDraft((d) => {
      if (!d) return d;
      const next = { ...d, ...patch };
      if ("category" in patch && patch.category) {
        const cat = categories.find((c) => c.id === Number(patch.category));
        if (cat) next.category_name = cat.name;
      }
      return next;
    });

  const confirmDraft = async () => {
    if (!draft || draftSaving) return;
    setDraftError("");
    const hasCategory = draft.category !== "" && draft.category !== null && draft.category !== undefined;
    try {
      if (!draft.amount || Number(draft.amount) <= 0) throw new Error("Enter an amount greater than zero.");
      if (!hasCategory && !(draft.category_name || "").trim()) throw new Error("Choose a category or type a new category name.");
      setDraftSaving(true);
      const body = {
        amount: Number(draft.amount),
        type: draft.type,
        date: draft.date || today,
        description: (draft.description || "").trim(),
        payment_method: draft.payment_method || "",
        category: hasCategory ? Number(draft.category) : undefined,
        new_category_name: hasCategory ? undefined : draft.category_name.trim(),
      };
      const saved = await saveEntry(body, draft.source === "sarvam+validation" ? "text" : "text");
      const label = saved.category_name || (hasCategory ? catMap[Number(draft.category)]?.name : body.new_category_name) || "your category";
      setDraft(null);
      showToast(`Saved ${money(saved.amount)} — ${label}`);
      locateSaved(saved);
      notify();
      loadCategories();
      assistant.react("excited", "jump", `Saved ${money(saved.amount)} to ${label} on ${prettyDate(saved.date, { short: true })}.`);
    } catch (err) {
      setDraftError((err && err.message) || "Could not save this draft.");
    } finally {
      setDraftSaving(false);
    }
  };

  const locateSaved = (saved) => {
    const date = saved?.date || today;
    if (saved?.date) {
      const monthOf = isoMonthOf(saved.date);
      setSelectedDate(saved.date);
      setMonth(monthOf);
      if (view === "week") setWeekAnchor(saved.date);
    }
  };

  // ---- manual add -----------------------------------------------------------------
  const submitManual = async (e) => {
    e.preventDefault();
    setFormError("");
    const hasCategory = form.category !== "" && form.category !== null && form.category !== undefined;
    try {
      if (!form.amount || Number(form.amount) <= 0) throw new Error("Enter an amount greater than zero.");
      if (!hasCategory && !form.category_name.trim()) throw new Error("Choose a category or type a new one.");
      if (!form.date) throw new Error("Pick a date.");
      setFormSaving(true);
      const body = {
        amount: Number(form.amount),
        type: form.type,
        date: form.date,
        description: form.description.trim(),
        payment_method: form.payment_method || "",
        category: hasCategory ? Number(form.category) : undefined,
        new_category_name: hasCategory ? undefined : form.category_name.trim(),
      };
      const saved = await saveEntry(body, "manual");
      const label = saved.category_name || (hasCategory ? catMap[Number(form.category)]?.name : body.new_category_name) || "your category";
      showToast(`Saved ${money(saved.amount)} — ${label}`);
      setForm((prev) => ({ ...emptyForm(saved.date || today), type: prev.type }));
      setSelectedDate(saved.date || today);
      setMonth(isoMonthOf(saved.date || today));
      if (view === "week") setWeekAnchor(saved.date || today);
      notify();
      loadCategories();
      assistant.react("excited", "jump", `Added ${money(saved.amount)} to ${label} on ${prettyDate(saved.date || today, { short: true })}.`);
    } catch (err) {
      setFormError((err && err.message) || "Could not save this entry.");
    } finally {
      setFormSaving(false);
    }
  };

  // ---- editing and deleting from the day panel --------------------------------------
  const startEdit = (entry) => {
    setEditId(entry.id);
    setDeleteId(null);
    setEditError("");
    setEdit({
      amount: entry.amount,
      type: entry.type,
      category: entry.category ?? "",
      description: entry.description || "",
      date: entry.date,
      payment_method: entry.payment_method || "",
    });
  };

  const saveEdit = async () => {
    if (!edit || editSaving) return;
    setEditError("");
    try {
      if (!edit.amount || Number(edit.amount) <= 0) throw new Error("Enter an amount greater than zero.");
      if (edit.category === "" || edit.category === null || edit.category === undefined) throw new Error("Pick a category for this entry.");
      setEditSaving(true);
      await updateEntry(editId, {
        amount: Number(edit.amount),
        type: edit.type,
        category: Number(edit.category),
        description: (edit.description || "").trim(),
        date: edit.date,
        payment_method: edit.payment_method || "",
      });
      setEditId(null);
      setEdit(null);
      showToast("Entry updated.");
      notify();
      assistant.react("happy", "nod", "Updated that entry. Your totals and reports now reflect the change.");
    } catch (err) {
      setEditError((err && err.message) || "Could not update that entry.");
    } finally {
      setEditSaving(false);
    }
  };

  const confirmDelete = async (entry) => {
    setDeletingId(entry.id);
    try {
      await removeEntry(entry.id);
      setDeleteId(null);
      if (editId === entry.id) {
        setEditId(null);
        setEdit(null);
      }
      showToast("Entry deleted.");
      notify();
      assistant.react("worried", "nod", `Deleted that ${entry.category_name} entry. Your totals and reports are updated.`);
    } catch (err) {
      showToast((err && err.message) || "Could not delete that entry.");
    } finally {
      setDeletingId(null);
    }
  };

  // ---- calculator ---------------------------------------------------------------------
  const runCalc = async (raw) => {
    const text = String(raw ?? calc.input).trim();
    if (!text) return;
    setCalc((prev) => ({ ...prev, busy: true, error: "", input: raw === undefined ? "" : prev.input }));
    try {
      const res = await assistant.askFromPage(text, { voice: true, page: "expenses" });
      if (!res) return;
      const c = res.calculator;
      if (res.intent === "calculator" && c && !["error", "prompt"].includes(c.kind)) {
        setCalc((prev) => ({
          ...prev,
          busy: false,
          error: "",
          speech: res.speech || "",
          result: { ...c, speech: res.speech || "" },
          history: c.history || prev.history,
        }));
      } else if (res.intent === "calculator") {
        setCalc((prev) => ({ ...prev, busy: false, error: res.speech || "I couldn't calculate that." }));
      } else {
        setCalc((prev) => ({ ...prev, busy: false, error: "", speech: res.speech || "" }));
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
      setCalc((prev) => ({ ...prev, busy: false, error: (err && err.message) || "The calculator request failed." }));
    }
  };

  const onCalcSubmit = (e) => {
    e.preventDefault();
    runCalc();
  };

  useEffect(() => {
    const onTurn = (event) => {
      const res = event.detail;
      const c = res && res.calculator;
      if (!c) return;
      if (["error", "prompt"].includes(c.kind)) {
        setCalc((prev) => ({ ...prev, busy: false, error: res.speech || "I couldn't calculate that." }));
      } else {
        setCalc((prev) => ({
          ...prev,
          busy: false,
          error: "",
          speech: res.speech || "",
          result: { ...c, speech: res.speech || "" },
          history: c.history || prev.history,
        }));
      }
    };
    window.addEventListener("smartspend:assistant-turn", onTurn);
    return () => window.removeEventListener("smartspend:assistant-turn", onTurn);
  }, []);

  // ---- render helpers ---------------------------------------------------------------------
  const catColor = (entry) => catMap[entry.category]?.color || "var(--accent)";
  const highlightVisible = filterType !== "income";
  const dayEntries = entriesForDay(selectedDate);
  const dayTotals = totalsFor(selectedDate);
  const allDayEntries = calendar[selectedDate]?.entries || [];
  const historyList = (calc.result?.history || calc.history || []).slice(-6).reverse();
  const headerTitle = view === "month" ? monthTitle(month) : `${prettyDate(weekStart, { short: true })} – ${prettyDate(weekEnd)}`;
  const filtersActive = filterType !== "all" || filterCategory !== "all";

  return (
    <div className="page-stack">
      <div className="expenses-grid">
        <div className="col-main">
          <section className="card calendar-card" aria-label="Spending calendar">
            <div className="cal-head">
              <div>
                <span className="eyebrow">Calendar · {view === "month" ? "Month" : "Week"}</span>
                <h3>{headerTitle}</h3>
              </div>
              <div className="cal-controls">
                <div className="segmented" role="group" aria-label="Calendar view">
                  <button type="button" className={view === "month" ? "is-active" : ""} onClick={() => switchView("month")} aria-pressed={view === "month"}>Month</button>
                  <button type="button" className={view === "week" ? "is-active" : ""} onClick={() => switchView("week")} aria-pressed={view === "week"}>Week</button>
                </div>
                <div className="cal-nav">
                  <button type="button" className="icon-btn" onClick={goPrev} aria-label={view === "month" ? "Previous month" : "Previous week"}>‹</button>
                  <button type="button" className="ghost-button" onClick={goToday}>Today</button>
                  <button type="button" className="icon-btn" onClick={goNext} aria-label={view === "month" ? "Next month" : "Next week"}>›</button>
                </div>
              </div>
            </div>

            <div className="cal-filters">
              <label className="filter-field">
                <span>Type</span>
                <select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                  <option value="all">All types</option>
                  <option value="expense">Expenses</option>
                  <option value="income">Income</option>
                </select>
              </label>
              <label className="filter-field">
                <span>Category</span>
                <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                  <option value="all">All categories</option>
                  {categories
                    .filter((cat) => cat.is_active || calendarHasCategory(calendar, cat.id))
                    .map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>{cat.name}</option>
                    ))}
                </select>
              </label>
              {filtersActive ? (
                <button type="button" className="ghost-button" onClick={() => { setFilterType("all"); setFilterCategory("all"); }}>
                  Clear filters
                </button>
              ) : null}
              <span className="cal-legend">
                <i className="dot-expense" /> expense
                <i className="dot-income" /> income
                <i className="dot-high" /> unusually high
              </span>
            </div>

            {calError ? (
              <p className="inline-error" role="alert">{calError}</p>
            ) : null}

            {view === "month" ? (
              <>
                <div className="cal-weekdays" aria-hidden="true">
                  {WEEKDAYS.map((day) => (
                    <span key={day}>{day}</span>
                  ))}
                </div>
                <div className={`cal-grid${calLoading ? " is-loading" : ""}`} role="grid" aria-label={`${monthTitle(month)} calendar`}>
                  {monthCells(month).map((date, index) => {
                    if (!date) return <span key={`empty-${index}`} className="cal-empty" aria-hidden="true" />;
                    const totals = totalsFor(date);
                    const high = highDays.has(date);
                    const classes = [
                      "cal-day",
                      date === today ? "is-today" : "",
                      date === selectedDate ? "is-selected" : "",
                      high ? "is-high" : "",
                      totals.count > 0 ? "has-items" : "",
                    ].filter(Boolean).join(" ");
                    return (
                      <button key={date} type="button" className={classes} onClick={() => selectDate(date)} aria-label={`${prettyDate(date)}: ${totals.count} transactions, expenses ${money(totals.expense)}, income ${money(totals.income)}`} aria-pressed={date === selectedDate}>
                        <span className="cal-day-top">
                          <span className="day-num">{Number(date.slice(8))}</span>
                          {high && highlightVisible ? <span className="cal-high" title="Unusually high spending">High</span> : null}
                        </span>
                        <span className="cal-totals">
                          {totals.expense > 0 ? <span className="cal-expense">−{compactMoney(totals.expense)}</span> : null}
                          {totals.income > 0 ? <span className="cal-income">+{compactMoney(totals.income)}</span> : null}
                        </span>
                        {totals.count > 0 ? <span className="cal-count">{totals.count} item{totals.count > 1 ? "s" : ""}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className={`cal-week${calLoading ? " is-loading" : ""}`} aria-label="Week view">
                {weekDates.map((date) => {
                  const totals = totalsFor(date);
                  const entries = entriesFor(date);
                  const high = highDays.has(date);
                  const classes = [
                    "cal-week-day",
                    date === today ? "is-today" : "",
                    date === selectedDate ? "is-selected" : "",
                    high ? "is-high" : "",
                  ].filter(Boolean).join(" ");
                  return (
                    <button key={date} type="button" className={classes} onClick={() => selectDate(date)} aria-pressed={date === selectedDate}>
                      <span className="cal-week-head">
                        <small>{weekdayShort(date)}</small>
                        <strong>{Number(date.slice(8))} {monthTitle(date.slice(0, 7)).split(" ")[0].slice(0, 3)}</strong>
                        {high && highlightVisible ? <span className="cal-high">High</span> : null}
                      </span>
                      <span className="cal-totals">
                        {totals.expense > 0 ? <span className="cal-expense">−{compactMoney(totals.expense)}</span> : null}
                        {totals.income > 0 ? <span className="cal-income">+{compactMoney(totals.income)}</span> : null}
                      </span>
                      <ul className="cal-week-items">
                        {entries.slice(0, 3).map((entry) => (
                          <li key={entry.id}>
                            <i style={{ background: catColor(entry) }} />
                            <span>{entry.category_name}</span>
                            <b>{compactMoney(entry.amount)}</b>
                          </li>
                        ))}
                        {entries.length > 3 ? <li className="cal-more">+{entries.length - 3} more</li> : null}
                        {entries.length === 0 ? <li className="cal-more">No entries</li> : null}
                      </ul>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="cal-footnote">
              {filtersActive
                ? "Totals follow your filters. Clear filters to see the full month."
                : "Click any day to see its details. “High” marks days far above your usual daily spending."}
            </p>
          </section>

          <section className="card day-card" aria-label="Day details">
            <div className="card-head">
              <div>
                <span className="eyebrow">Day details</span>
                <h3>{prettyDate(selectedDate, { weekday: true })}</h3>
              </div>
              <div className="day-totals">
                <span className="is-income">+{money(dayTotals.income)}</span>
                <span className="is-expense">−{money(dayTotals.expense)}</span>
                <strong>Net {money(dayTotals.net, { sign: true })}</strong>
              </div>
            </div>
            {filtersActive && allDayEntries.length > 0 ? (
              <p className="muted-line">Showing {dayEntries.length} of {allDayEntries.length} entries on this day because filters are active.</p>
            ) : null}
            {dayEntries.length === 0 ? (
              <div className="day-empty">
                <p>{allDayEntries.length > 0 && filtersActive ? "No entries match the current filters." : "No transactions recorded on this day."}</p>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => {
                    setAddMode("manual");
                    setForm((prev) => ({ ...prev, date: selectedDate }));
                    addRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    window.setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 350);
                  }}
                >
                  Record something for this day
                </button>
              </div>
            ) : (
              <ul className="tx-list is-detail">
                {dayEntries.map((entry) => (
                  <li key={entry.id} className={editId === entry.id ? "is-editing" : ""}>
                    <span className="cat-dot" style={{ background: catColor(entry) }} />
                    <div className="tx-info">
                      <strong>{entry.description || entry.category_name}</strong>
                      <small>
                        {entry.category_name} · {paymentLabel(entry.payment_method)} · {entry.input_method || "manual"}
                      </small>
                    </div>
                    <span className={`tx-amount is-${entry.type}`}>
                      {entry.type === "income" ? "+" : "−"}{money(entry.amount)}
                    </span>
                    <div className="tx-actions">
                      {deleteId === entry.id ? (
                        <>
                          <button type="button" className="danger-button" disabled={deletingId === entry.id} onClick={() => confirmDelete(entry)}>
                            {deletingId === entry.id ? "Deleting…" : "Confirm delete"}
                          </button>
                          <button type="button" className="ghost-button" onClick={() => setDeleteId(null)}>Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="ghost-button" onClick={() => startEdit(entry)}>{editId === entry.id ? "Editing…" : "Edit"}</button>
                          <button type="button" className="ghost-button is-danger" onClick={() => { setDeleteId(entry.id); setEditId(null); setEdit(null); }}>Delete</button>
                        </>
                      )}
                    </div>
                    {editId === entry.id && edit ? (
                      <div className="edit-panel">
                        <Field label="Amount">
                          <input type="number" min="0.01" step="0.01" inputMode="decimal" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} />
                        </Field>
                        <Field label="Type">
                          <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                            <option value="expense">Expense</option>
                            <option value="income">Income</option>
                          </select>
                        </Field>
                        <Field label="Category">
                          <select value={String(edit.category)} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
                            {categories.map((cat) => (
                              <option key={cat.id} value={String(cat.id)}>{cat.name}{cat.is_active ? "" : " (inactive)"}</option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Date">
                          <input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} />
                        </Field>
                        <Field label="Payment method">
                          <select value={edit.payment_method || ""} onChange={(e) => setEdit({ ...edit, payment_method: e.target.value })}>
                            {PAYMENT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Note" className="is-wide">
                          <input value={edit.description} maxLength={200} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="What was this for?" />
                        </Field>
                        {editError ? <p className="inline-error is-wide" role="alert">{editError}</p> : null}
                        <div className="edit-actions">
                          <button type="button" className="primary" disabled={editSaving} onClick={saveEdit}>{editSaving ? "Saving…" : "Save changes"}</button>
                          <button type="button" className="ghost-button" onClick={() => { setEditId(null); setEdit(null); setEditError(""); }}>Close</button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="col-side">
          <section className="card add-card" ref={addRef} aria-label="Add money entry">
            <div className="card-head">
              <div>
                <span className="eyebrow">Money in & out</span>
                <h3>Add an expense or income</h3>
              </div>
              <span className="add-icon" aria-hidden="true"><WalletIcon width={20} height={20} /></span>
            </div>
            <div className="segmented is-full" role="group" aria-label="Entry method">
              <button type="button" className={addMode === "text" ? "is-active" : ""} onClick={() => setAddMode("text")} aria-pressed={addMode === "text"}>Quick text or voice</button>
              <button type="button" className={addMode === "manual" ? "is-active" : ""} onClick={() => setAddMode("manual")} aria-pressed={addMode === "manual"}>Manual form</button>
            </div>

            {addMode === "text" ? (
              <>
                <p className="add-hint">Say or type it naturally. Money Buddy extracts the details and asks you to confirm before anything is saved.</p>
                <form className="quick-form" onSubmit={submitQuick}>
                  <input
                    value={quickText}
                    onChange={(e) => setQuickText(e.target.value)}
                    placeholder="e.g. 500 on food"
                    aria-label="Describe an expense or income"
                    maxLength={400}
                  />
                  <button
                    type="button"
                    className="mic-button"
                    onClick={() => {
                      assistant.setOpen(true);
                      assistant.startVoice();
                    }}
                    aria-label="Speak an expense to Money Buddy"
                    title="Speak an expense (opens Money Buddy)"
                  >
                    <MicIcon />
                  </button>
                  <button type="submit" className="primary quick-submit" disabled={quickBusy || !quickText.trim()}>
                    {quickBusy ? <span className="spinner" /> : <SparkIcon width={17} height={17} />}
                    {quickBusy ? "Reading…" : "Prepare draft"}
                  </button>
                </form>
                <p className="add-samples">Try &ldquo;500 on food via UPI&rdquo; · &ldquo;Auto 120 yesterday&rdquo; · &ldquo;Salary 30000 credited&rdquo;</p>
                {draftError ? <p className="inline-error" role="alert">{draftError}</p> : null}
                {draft ? (
                  <div className="draft-panel">
                    <div className="draft-panel-head">
                      <strong>Confirm this draft</strong>
                      <span className="pill">{draft.source === "sarvam+validation" ? "Sarvam AI + validated" : "SmartSpend rules"}</span>
                    </div>
                    {draft.speech ? <p className="draft-speech">“{draft.speech}”</p> : null}
                    <div className="draft-form">
                      <Field label="Amount (₹)">
                        <input type="number" min="0.01" step="0.01" inputMode="decimal" value={draft.amount} onChange={(e) => updateDraft({ amount: e.target.value })} />
                      </Field>
                      <Field label="Type">
                        <select value={draft.type} onChange={(e) => updateDraft({ type: e.target.value })}>
                          <option value="expense">Expense</option>
                          <option value="income">Income</option>
                        </select>
                      </Field>
                      <Field label="Category">
                        <select value={draft.category === "" || draft.category === null ? "" : String(draft.category)} onChange={(e) => updateDraft({ category: e.target.value ? Number(e.target.value) : "", category_name: e.target.value ? "" : draft.category_name })}>
                          <option value="">＋ New category…</option>
                          {activeCategories.map((cat) => (
                            <option key={cat.id} value={String(cat.id)}>{cat.name}</option>
                          ))}
                        </select>
                      </Field>
                      {draft.category === "" || draft.category === null ? (
                        <Field label="New category name">
                          <input value={draft.category_name} maxLength={40} placeholder="e.g. Pet Care" onChange={(e) => updateDraft({ category_name: e.target.value })} />
                        </Field>
                      ) : null}
                      <Field label="Date">
                        <input type="date" value={draft.date} onChange={(e) => updateDraft({ date: e.target.value })} />
                      </Field>
                      <Field label="Payment method">
                        <select value={draft.payment_method || ""} onChange={(e) => updateDraft({ payment_method: e.target.value })}>
                          {PAYMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Note" className="is-wide">
                        <input value={draft.description} maxLength={200} onChange={(e) => updateDraft({ description: e.target.value })} placeholder="What was this for?" />
                      </Field>
                    </div>
                    {draftError ? <p className="inline-error" role="alert">{draftError}</p> : null}
                    <div className="draft-actions">
                      <button type="button" className="primary" disabled={draftSaving} onClick={confirmDraft}>{draftSaving ? "Saving…" : "Confirm & save"}</button>
                      <button type="button" className="ghost-button" disabled={draftSaving} onClick={() => { setDraft(null); setDraftError(""); }}>Discard</button>
                    </div>
                    <p className="draft-footnote">Nothing is saved to your calendar until you press Confirm &amp; save.</p>
                  </div>
                ) : null}
              </>
            ) : (
              <form className="manual-form" onSubmit={submitManual}>
                <Field label="Amount (₹)">
                  <input ref={amountRef} type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
                </Field>
                <Field label="Type">
                  <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </Field>
                <Field label="Category">
                  <select value={form.category === "" ? "" : String(form.category)} onChange={(e) => setForm({ ...form, category: e.target.value, category_name: e.target.value ? "" : form.category_name })}>
                    <option value="">＋ New category…</option>
                    {activeCategories.map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>{cat.name}</option>
                    ))}
                  </select>
                </Field>
                {form.category === "" ? (
                  <Field label="New category name">
                    <input value={form.category_name} maxLength={40} placeholder="e.g. Pet Care" onChange={(e) => setForm({ ...form, category_name: e.target.value })} />
                  </Field>
                ) : null}
                <Field label="Date">
                  <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </Field>
                <Field label="Payment method">
                  <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                    {PAYMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Note" className="is-wide">
                  <input value={form.description} maxLength={200} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Lunch with team" />
                </Field>
                {formError ? <p className="inline-error is-wide" role="alert">{formError}</p> : null}
                <button type="submit" className="primary is-wide" disabled={formSaving}>{formSaving ? "Saving…" : "Save entry"}</button>
              </form>
            )}
          </section>

          <section className="card calc-card" aria-label="Conversational calculator">
            <div className="card-head">
              <div>
                <span className="eyebrow">Conversational calculator</span>
                <h3>Work out the numbers</h3>
              </div>
              <span className="pill">Deterministic math</span>
            </div>
            <div className="calc-screen" aria-live="polite">
              {calc.result ? (
                <>
                  <span className="calc-screen-label">Result</span>
                  <strong>{calc.result.display || money(calc.result.value)}</strong>
                  <code>{calc.result.expression}</code>
                </>
              ) : (
                <>
                  <span className="calc-screen-label">Ready</span>
                  <strong>0</strong>
                  <code>Ask in words or type an expression</code>
                </>
              )}
              {calc.busy ? <span className="calc-busy"><span className="spinner" /> Calculating…</span> : null}
            </div>
            {calc.error ? <p className="inline-error" role="alert">{calc.error}</p> : null}
            {!calc.error && calc.speech && calc.result && calc.result.speech ? <p className="calc-speech">“{calc.result.speech}”</p> : null}
            {!calc.result && !calc.error && calc.speech ? <p className="calc-speech">“{calc.speech}”</p> : null}
            <CalcResult result={calc.result} />
            <form className="calc-form" onSubmit={onCalcSubmit}>
              <input
                value={calc.input}
                onChange={(e) => setCalc((prev) => ({ ...prev, input: e.target.value }))}
                placeholder="e.g. 5000 minus 1200, or 18% of 2500"
                aria-label="Calculator expression"
                maxLength={400}
                inputMode="text"
              />
              <button
                type="button"
                className="mic-button"
                onClick={() => {
                  assistant.setOpen(true);
                  assistant.startVoice();
                }}
                aria-label="Speak a calculation to Money Buddy"
                title="Speak a calculation (opens Money Buddy)"
              >
                <MicIcon />
              </button>
              <button type="submit" className="calc-send" aria-label="Calculate"><SendIcon /></button>
            </form>
            <div className="chip-row" aria-label="Calculator examples">
              {(calc.result ? FOLLOW_UPS : CALC_EXAMPLES).map((example) => (
                <button key={example} type="button" className="chip" disabled={calc.busy} onClick={() => runCalc(example)}>
                  {example}
                </button>
              ))}
            </div>
            {historyList.length > 0 ? (
              <div className="calc-history">
                <div className="calc-history-head">
                  <span className="mp-section-label">History</span>
                  <button type="button" className="small-link" onClick={() => setCalc((prev) => ({ ...prev, result: null, error: "", speech: "" }))}>Hide result</button>
                </div>
                <ol>
                  {historyList.map((item, index) => (
                    <li key={`${item.expression}-${index}`}>
                      <span>{item.expression}</span>
                      <b>{item.display}</b>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            <p className="calc-footnote">
              Follow-ups like &ldquo;Now add 500&rdquo; or &ldquo;What if I save this every month?&rdquo; build on the last result.
              Affordability checks use your real recorded balance and budget. Calculations never leave SmartSpend as raw sums —
              Money Buddy only speaks the answers it computes.
            </p>
          </section>
        </div>
      </div>
      <Toast message={toast} />
    </div>
  );
}

function calendarHasCategory(calendar, id) {
  return Object.values(calendar).some((day) => (day.entries || []).some((entry) => entry.category === id));
}
