import { useCallback, useEffect, useState } from "react";
import { downloadFile } from "../api";
import {
  addMemory,
  createGoal,
  deleteAccount,
  getCategories,
  getGoals,
  getMemories,
  getProfile,
  removeGoal,
  removeMemory,
  updateCategory,
  updateGoal,
  updateMemory,
  updateProfile,
} from "../entries";
import { LANGUAGES, useAssistant } from "../AssistantContext.jsx";
import { CURRENCY_CHOICES, money, pct, prettyDate, setCurrency } from "../format.js";
import { Field, ProgressBar, Spinner, Toast, useToast } from "../ui.jsx";
import { DownloadIcon, SparkIcon, WalletIcon } from "../icons.jsx";

const PROFILE_LANGUAGES = LANGUAGES.filter((item) => item.code !== "auto");
const GOAL_PRIORITIES = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];
const GOAL_STATUSES = [
  { value: "active", label: "Active" },
  { value: "achieved", label: "Achieved" },
  { value: "paused", label: "Paused" },
];
const NOTE_KINDS = [
  { value: "fact", label: "Fact" },
  { value: "preference", label: "Preference" },
  { value: "pattern", label: "Pattern" },
];
const PRIORITY_SUGGESTIONS = ["Save more", "Control food spending", "Emergency fund", "Clear debt", "Invest monthly", "Spend mindfully"];

function emptyGoalForm() {
  return { name: "", target_amount: "", saved_amount: "", target_date: "", priority: "medium" };
}

function emptyNoteForm() {
  return { content: "", kind: "fact", importance: 3 };
}

function flattenErrors(err) {
  if (!err) return "";
  if (typeof err === "string") return err;
  return Object.values(err)
    .flat()
    .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
    .join(" ");
}

/** Turn an API error (with field errors on err.data) into { field: message }. */
function fieldErrorsFrom(err, fallback) {
  const data = err && err.data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const out = {};
    Object.entries(data).forEach(([key, value]) => {
      const message = Array.isArray(value) ? value[0] : value;
      out[key] = typeof message === "string" ? message : flattenErrors(message);
    });
    return out;
  }
  return { detail: (err && err.message) || fallback };
}

// ---------------------------------------------------------------- goals
function GoalCard({ goal, onChanged, notify }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ saved_amount: goal.saved_amount, target_amount: goal.target_amount, target_date: goal.target_date || "", priority: goal.priority, status: goal.status, name: goal.name });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const tone = goal.achieved ? "good" : goal.status === "paused" ? "neutral" : goal.on_track ? "gold" : "danger";

  const startEdit = () => {
    setForm({
      saved_amount: goal.saved_amount,
      target_amount: goal.target_amount,
      target_date: goal.target_date || "",
      priority: goal.priority,
      status: goal.status,
      name: goal.name,
    });
    setError("");
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    setError("");
    if (!form.name.trim()) {
      setError("Give your goal a name.");
      return;
    }
    if (!form.target_amount || Number(form.target_amount) <= 0) {
      setError("Enter a target amount greater than zero.");
      return;
    }
    setSaving(true);
    try {
      await updateGoal(goal.id, {
        name: form.name.trim(),
        target_amount: Number(form.target_amount),
        saved_amount: form.saved_amount === "" ? 0 : Number(form.saved_amount),
        target_date: form.target_date || null,
        priority: form.priority,
        status: form.status,
      });
      setEditing(false);
      await onChanged("Goal updated. Money Buddy will use the new figures right away.");
    } catch (err) {
      setError(flattenErrors((err && err.data) || (err && err.message) || err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await removeGoal(goal.id);
      await onChanged("Goal removed.");
    } catch (err) {
      setError(err.message || "Could not remove this goal.");
      setSaving(false);
    }
  };

  return (
    <li className={`goal-card is-${tone}`}>
      <div className="goal-top">
        <div className="goal-title">
          <strong>{goal.name}</strong>
          <span className="goal-tags">
            <span className={`tag is-${goal.priority}`}>{goal.priority} priority</span>
            <span className={`tag is-${goal.status}`}>{goal.status}</span>
            {goal.achieved ? <span className="tag is-good">achieved</span> : null}
          </span>
        </div>
        <div className="goal-amount">
          <strong>{money(goal.saved_amount)}</strong>
          <small>of {money(goal.target_amount)}</small>
        </div>
      </div>
      <ProgressBar value={Number(goal.percent)} tone={tone} />
      <div className="goal-meta">
        <span>
          {goal.achieved
            ? "Target reached — well done!"
            : `${money(goal.remaining)} to go`}
          {!goal.achieved && goal.target_date
            ? ` · ${prettyDate(goal.target_date, { short: true })}${goal.months_left !== null ? ` (${goal.months_left} month${goal.months_left === 1 ? "" : "s"} left)` : ""}`
            : ""}
        </span>
        {!goal.achieved && goal.required_monthly && Number(goal.required_monthly) > 0 ? (
          <span>{goal.on_track ? "Save about" : "Needs about"} {money(goal.required_monthly)}/month</span>
        ) : null}
      </div>
      {!goal.achieved && goal.target_date && !goal.on_track ? (
        <p className="inline-note is-warn">The target date has passed while the goal is still short of its target. Update the date or add to savings.</p>
      ) : null}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}

      {editing ? (
        <div className="goal-edit">
          <Field label="Goal name">
            <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Target amount">
            <input type="number" min="0.01" step="0.01" inputMode="decimal" value={form.target_amount} onChange={(e) => setForm({ ...form, target_amount: e.target.value })} />
          </Field>
          <Field label="Saved so far">
            <input type="number" min="0" step="0.01" inputMode="decimal" value={form.saved_amount} onChange={(e) => setForm({ ...form, saved_amount: e.target.value })} />
          </Field>
          <Field label="Target date" hint="Optional">
            <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} />
          </Field>
          <Field label="Priority">
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {GOAL_PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {GOAL_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </Field>
          <div className="goal-edit-actions is-wide">
            <button type="button" className="primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save goal"}</button>
            <button type="button" className="ghost-button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="goal-actions">
          {confirming ? (
            <>
              <span className="confirm-text">Remove this goal?</span>
              <button type="button" className="danger-button" disabled={saving} onClick={remove}>{saving ? "Removing…" : "Yes, remove"}</button>
              <button type="button" className="ghost-button" onClick={() => setConfirming(false)}>Keep</button>
            </>
          ) : (
            <>
              <button type="button" className="ghost-button" onClick={startEdit}>Edit / add savings</button>
              <button type="button" className="ghost-button is-danger" onClick={() => setConfirming(true)}>Remove</button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- memories
function MemoryRow({ memory, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(memory.content);
  const [importance, setImportance] = useState(memory.importance);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const save = async () => {
    if (saving) return;
    if (!content.trim()) {
      setError("The note can't be empty.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await updateMemory(memory.id, { content: content.trim(), importance: Number(importance) });
      setEditing(false);
      await onChanged("Memory note updated.");
    } catch (err) {
      setError(flattenErrors((err && err.data) || (err && err.message) || err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await removeMemory(memory.id);
      await onChanged("Memory note removed.");
    } catch (err) {
      setError(flattenErrors((err && err.data) || (err && err.message) || err));
      setSaving(false);
    }
  };

  return (
    <li className={`memory-row${memory.editable ? " is-note" : " is-auto"}`}>
      <div className="memory-head">
        <span className={`tag is-${memory.kind}`}>{memory.kind_label || memory.kind}</span>
        <span className={`source-tag${memory.source === "auto" ? " is-auto" : " is-user"}`}>
          {memory.source === "auto" ? "From your records · auto" : "Your note"}
        </span>
        {memory.editable ? <span className="importance" title="Importance">Importance {memory.importance}/5</span> : null}
      </div>
      {editing ? (
        <div className="memory-edit">
          <textarea rows={3} value={content} maxLength={500} onChange={(e) => setContent(e.target.value)} aria-label="Memory note" />
          <div className="memory-edit-row">
            <label>
              Importance
              <select value={importance} onChange={(e) => setImportance(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <div className="memory-actions">
              <button type="button" className="primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save note"}</button>
              <button type="button" className="ghost-button" onClick={() => { setEditing(false); setContent(memory.content); setError(""); }}>Cancel</button>
            </div>
          </div>
        </div>
      ) : (
        <p className="memory-content">{memory.content}</p>
      )}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}
      {memory.editable && !editing ? (
        <div className="memory-actions">
          {confirming ? (
            <>
              <span className="confirm-text">Delete this note?</span>
              <button type="button" className="danger-button" disabled={saving} onClick={remove}>{saving ? "Deleting…" : "Yes, delete"}</button>
              <button type="button" className="ghost-button" onClick={() => setConfirming(false)}>Keep</button>
            </>
          ) : (
            <>
              <button type="button" className="ghost-button" onClick={() => setEditing(true)}>Edit</button>
              <button type="button" className="ghost-button is-danger" onClick={() => setConfirming(true)}>Delete</button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------- page
export default function ProfilePage() {
  const assistant = useAssistant();
  const { toast, show: showToast } = useToast();

  const [profile, setProfile] = useState(null);
  const [goals, setGoals] = useState({ goals: [], count: 0, active: 0, achieved: 0, total_target: "0", total_saved: "0" });
  const [memories, setMemories] = useState({ memories: [], auto_count: 0, note_count: 0 });
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // personal + financial forms
  const [personal, setPersonal] = useState({ name: "", last_name: "", email: "", language: "en-IN", currency: "INR" });
  const [personalErrors, setPersonalErrors] = useState({});
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [financial, setFinancial] = useState({ monthly_income: "", savings_target: "", monthly_budget: "" });
  const [financialErrors, setFinancialErrors] = useState({});
  const [savingFinancial, setSavingFinancial] = useState(false);
  const [newPriority, setNewPriority] = useState("");
  const [budgetDrafts, setBudgetDrafts] = useState({});
  const [savingBudget, setSavingBudget] = useState(null);
  const [budgetError, setBudgetError] = useState("");

  // goals
  const [goalForm, setGoalForm] = useState(emptyGoalForm);
  const [goalErrors, setGoalErrors] = useState({});
  const [savingGoal, setSavingGoal] = useState(false);

  // memories
  const [noteForm, setNoteForm] = useState(emptyNoteForm);
  const [noteError, setNoteError] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // data & danger zone
  const [exporting, setExporting] = useState("");
  const [deleteForm, setDeleteForm] = useState({ password: "", confirm: "" });
  const [deleteErrors, setDeleteErrors] = useState({});
  const [deleting, setDeleting] = useState(false);

  const applyProfile = useCallback((p) => {
    setProfile(p);
    setPersonal({ name: p.name || "", last_name: p.last_name || "", email: p.email || "", language: p.language || "en-IN", currency: p.currency || "INR" });
    setFinancial({
      monthly_income: p.monthly_income ?? "",
      savings_target: p.savings_target ?? "",
      monthly_budget: p.monthly_budget ?? "",
    });
  }, []);

  const broadcastProfile = (p) => {
    if (p.currency) setCurrency(p.currency);
    window.dispatchEvent(new CustomEvent("smartspend:profile", { detail: p }));
  };

  const reloadGoals = useCallback(
    () =>
      getGoals()
        .then(setGoals)
        .catch(() => {}),
    [],
  );
  const reloadMemories = useCallback(
    () =>
      getMemories()
        .then(setMemories)
        .catch(() => {}),
    [],
  );
  const reloadProfile = useCallback(
    () =>
      getProfile()
        .then((p) => {
          applyProfile(p);
          broadcastProfile(p);
          return p;
        })
        .catch(() => null),
    [applyProfile],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [p, g, m, c] = await Promise.all([getProfile(), getGoals(), getMemories(), getCategories()]);
      applyProfile(p);
      broadcastProfile(p);
      setGoals(g);
      setMemories(m);
      setCategories(c || []);
      setBudgetDrafts(Object.fromEntries((c || []).map((cat) => [cat.id, cat.budget ?? ""])));
    } catch (err) {
      setLoadError(err.message || "Could not load your profile.");
    } finally {
      setLoading(false);
    }
  }, [applyProfile]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const afterMoneyChange = async (spoken, emotion = "happy", gesture = "nod") => {
    await Promise.all([reloadProfile(), reloadMemories()]);
    window.dispatchEvent(new CustomEvent("smartspend:refresh"));
    assistant.react(emotion, gesture, spoken);
    showToast(spoken);
  };

  // ---- personal -------------------------------------------------------------
  const savePersonal = async (e) => {
    e.preventDefault();
    if (savingPersonal) return;
    setSavingPersonal(true);
    setPersonalErrors({});
    try {
      const updated = await updateProfile({
        name: personal.name,
        last_name: personal.last_name,
        email: personal.email,
        language: personal.language,
        currency: personal.currency,
      });
      applyProfile(updated);
      broadcastProfile(updated);
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
      showToast("Personal details saved.");
      assistant.react("happy", "nod", "Your profile details are saved. I'll use your preferred language and currency in future replies.");
    } catch (err) {
      setPersonalErrors(fieldErrorsFrom(err, "Could not save your details."));
    } finally {
      setSavingPersonal(false);
    }
  };

  // ---- financial ------------------------------------------------------------
  const saveFinancial = async (e) => {
    e.preventDefault();
    if (savingFinancial) return;
    setSavingFinancial(true);
    setFinancialErrors({});
    const numOrNull = (value) => (value === "" || value === null || value === undefined ? null : Number(value));
    try {
      const updated = await updateProfile({
        monthly_income: numOrNull(financial.monthly_income),
        savings_target: numOrNull(financial.savings_target),
        monthly_budget: numOrNull(financial.monthly_budget),
      });
      applyProfile(updated);
      broadcastProfile(updated);
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
      await reloadMemories();
      showToast("Financial profile saved.");
      assistant.react("happy", "nod", "Financial profile updated. Budgets, savings targets and reports will use these figures.");
    } catch (err) {
      setFinancialErrors(fieldErrorsFrom(err, "Could not save your financial profile."));
    } finally {
      setSavingFinancial(false);
    }
  };

  const addPriority = async (value) => {
    const text = String(value || "").trim().slice(0, 40);
    if (!text || !profile) return;
    const priorities = profile.priorities || [];
    if (priorities.some((p) => p.toLowerCase() === text.toLowerCase())) {
      setNewPriority("");
      return;
    }
    if (priorities.length >= 8) {
      showToast("You can choose up to 8 priorities.");
      return;
    }
    try {
      const updated = await updateProfile({ priorities: [...priorities, text] });
      applyProfile(updated);
      broadcastProfile(updated);
      setNewPriority("");
      await reloadMemories();
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
    } catch (err) {
      showToast(err.message || "Could not add that priority.");
    }
  };

  const removePriority = async (item) => {
    if (!profile) return;
    try {
      const updated = await updateProfile({ priorities: (profile.priorities || []).filter((p) => p !== item) });
      applyProfile(updated);
      broadcastProfile(updated);
      await reloadMemories();
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
    } catch (err) {
      showToast(err.message || "Could not remove that priority.");
    }
  };

  const saveBudget = async (cat) => {
    if (savingBudget !== null) return;
    setBudgetError("");
    const raw = budgetDrafts[cat.id];
    const value = raw === "" || raw === null || raw === undefined ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setBudgetError(`Enter a valid budget for ${cat.name}.`);
      return;
    }
    setSavingBudget(cat.id);
    try {
      const updated = await updateCategory(cat.id, { budget: value });
      setCategories((list) => list.map((c) => (c.id === cat.id ? { ...c, ...updated } : c)));
      setBudgetDrafts((d) => ({ ...d, [cat.id]: updated.budget ?? "" }));
      window.dispatchEvent(new CustomEvent("smartspend:refresh"));
      await reloadMemories();
      showToast(value === null ? `${cat.name}: budget removed.` : `${cat.name}: budget set to ${money(value)}.`);
      assistant.react("happy", "nod", value === null ? `${cat.name} no longer has a budget limit.` : `${cat.name} budget saved. I'll flag it as you approach the limit.`);
    } catch (err) {
      setBudgetError(err.message || "Could not update that category budget.");
    } finally {
      setSavingBudget(null);
    }
  };

  // ---- goals ----------------------------------------------------------------
  const submitGoal = async (e) => {
    e.preventDefault();
    if (savingGoal) return;
    setSavingGoal(true);
    setGoalErrors({});
    try {
      if (!goalForm.name.trim()) throw Object.assign(new Error("Give your goal a name."), { field: "name" });
      if (!goalForm.target_amount || Number(goalForm.target_amount) <= 0) throw Object.assign(new Error("Enter a target amount greater than zero."), { field: "target_amount" });
      await createGoal({
        name: goalForm.name.trim(),
        target_amount: Number(goalForm.target_amount),
        saved_amount: goalForm.saved_amount === "" ? 0 : Number(goalForm.saved_amount),
        target_date: goalForm.target_date || null,
        priority: goalForm.priority,
      });
      setGoalForm(emptyGoalForm());
      await reloadGoals();
      await afterMoneyChange("Goal added. Ask Money Buddy how your goals are doing any time.", "excited", "jump");
    } catch (err) {
      if (err && err.field) setGoalErrors({ [err.field]: err.message });
      else setGoalErrors(fieldErrorsFrom(err, "Could not add that goal."));
    } finally {
      setSavingGoal(false);
    }
  };

  const onGoalChanged = async (message) => {
    await reloadGoals();
    await afterMoneyChange(message, "happy", "nod");
  };

  // ---- memories -------------------------------------------------------------
  const submitNote = async (e) => {
    e.preventDefault();
    if (savingNote) return;
    if (!noteForm.content.trim()) {
      setNoteError("Write something you want Money Buddy to remember.");
      return;
    }
    setSavingNote(true);
    setNoteError("");
    try {
      await addMemory({ content: noteForm.content.trim(), kind: noteForm.kind, importance: Number(noteForm.importance) });
      setNoteForm(emptyNoteForm());
      await reloadMemories();
      showToast("Memory note added.");
      assistant.react("happy", "nod", "I'll remember that and use it when answering your questions.");
    } catch (err) {
      setNoteError(flattenErrors((err && err.data) || (err && err.message) || "Could not save that note."));
    } finally {
      setSavingNote(false);
    }
  };

  const onMemoryChanged = async (message) => {
    await reloadMemories();
    showToast(message);
  };

  // ---- export & delete --------------------------------------------------------
  const runExport = async (format) => {
    if (exporting) return;
    setExporting(format);
    try {
      const name = await downloadFile(`/export/${format === "csv" ? "?format=csv" : ""}`, `smartspend-data.${format}`);
      showToast(`Downloaded ${name}`);
    } catch (err) {
      showToast(err.message || "The export could not be prepared.");
    } finally {
      setExporting("");
    }
  };

  const submitDelete = async (e) => {
    e.preventDefault();
    if (deleting) return;
    setDeleteErrors({});
    if ((deleteForm.confirm || "").trim().toUpperCase() !== "DELETE") {
      setDeleteErrors({ confirm: "Type DELETE to confirm account deletion." });
      return;
    }
    if (!deleteForm.password) {
      setDeleteErrors({ password: "Enter your password." });
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount({ password: deleteForm.password, confirm: "DELETE" });
      localStorage.removeItem("token");
      window.location.href = "/";
    } catch (err) {
      setDeleteErrors(fieldErrorsFrom(err, "Account could not be deleted."));
      setDeleting(false);
    }
  };

  if (loading && !profile) return <Spinner label="Opening your profile…" />;
  if (loadError && !profile) {
    return (
      <div className="card">
        <p className="inline-error" role="alert">{loadError}</p>
        <button type="button" className="primary" onClick={loadAll}>Try again</button>
      </div>
    );
  }
  if (!profile) return null;

  const priorities = profile.priorities || [];

  return (
    <div className="page-stack">
      <section className="card profile-hero">
        <span className="avatar is-xl" style={{ background: profile.avatar?.color || "var(--accent)" }}>
          {profile.avatar?.initials || "S"}
        </span>
        <div className="profile-hero-text">
          <span className="eyebrow">Account</span>
          <h2>{profile.name}</h2>
          <p>
            @{profile.username} · {profile.email}
          </p>
          <p className="profile-since">
            Member since {profile.account_created ? prettyDate(profile.account_created) : "—"} · {goals.count} goal{goals.count === 1 ? "" : "s"} ·{" "}
            {memories.memories.length} memor{memories.memories.length === 1 ? "y" : "ies"} stored
          </p>
        </div>
        <div className="profile-hero-badges">
          <span className="pill is-accent">{profile.currency}</span>
          <span className="pill">{PROFILE_LANGUAGES.find((l) => l.code === profile.language)?.label || profile.language}</span>
          <span className="pill">{profile.theme === "light" ? "Day mode" : "Night mode"}</span>
        </div>
      </section>

      <div className="profile-grid">
        {/* ------------------------------------------------ personal */}
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">Personal</span>
              <h3>Your details</h3>
            </div>
          </div>
          <form className="form-grid" onSubmit={savePersonal} noValidate>
            <Field label="Name" error={personalErrors.name}>
              <input value={personal.name} maxLength={60} autoComplete="given-name" onChange={(e) => setPersonal({ ...personal, name: e.target.value })} placeholder="Your name" />
            </Field>
            <Field label="Last name" error={personalErrors.last_name} hint="Optional">
              <input value={personal.last_name} maxLength={60} autoComplete="family-name" onChange={(e) => setPersonal({ ...personal, last_name: e.target.value })} placeholder="Last name" />
            </Field>
            <Field label="Email" error={personalErrors.email} className="is-wide">
              <input type="email" value={personal.email} autoComplete="email" onChange={(e) => setPersonal({ ...personal, email: e.target.value })} placeholder="you@example.com" />
            </Field>
            <Field label="Preferred language" error={personalErrors.language} hint="Used for replies and voice">
              <select value={personal.language} onChange={(e) => setPersonal({ ...personal, language: e.target.value })}>
                {PROFILE_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>{lang.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Currency" error={personalErrors.currency} hint="Display only — amounts are not converted">
              <select value={personal.currency} onChange={(e) => setPersonal({ ...personal, currency: e.target.value })}>
                {CURRENCY_CHOICES.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Username" hint="Cannot be changed">
              <input value={profile.username} readOnly disabled />
            </Field>
            <div className="form-actions is-wide">
              {personalErrors.detail ? <p className="inline-error" role="alert">{personalErrors.detail}</p> : <span />}
              <button type="submit" className="primary" disabled={savingPersonal}>{savingPersonal ? "Saving…" : "Save details"}</button>
            </div>
          </form>
        </section>

        {/* ------------------------------------------------ financial profile */}
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">Financial profile</span>
              <h3>Income, savings &amp; budget</h3>
            </div>
            <span className="pill">{profile.currency}</span>
          </div>
          <form className="form-grid is-three" onSubmit={saveFinancial} noValidate>
            <Field label={`Monthly income (${profile.currency})`} error={financialErrors.monthly_income} hint="Take-home per month">
              <input type="number" min="0" step="0.01" inputMode="decimal" value={financial.monthly_income} onChange={(e) => setFinancial({ ...financial, monthly_income: e.target.value })} placeholder="e.g. 60000" />
            </Field>
            <Field label={`Savings target (${profile.currency})`} error={financialErrors.savings_target} hint="Amount you want to save each month">
              <input type="number" min="0" step="0.01" inputMode="decimal" value={financial.savings_target} onChange={(e) => setFinancial({ ...financial, savings_target: e.target.value })} placeholder="e.g. 15000" />
            </Field>
            <Field label={`Expense budget (${profile.currency})`} error={financialErrors.monthly_budget} hint="Monthly spending limit — overrides the sum of category budgets">
              <input type="number" min="0" step="0.01" inputMode="decimal" value={financial.monthly_budget} onChange={(e) => setFinancial({ ...financial, monthly_budget: e.target.value })} placeholder="e.g. 40000" />
            </Field>
            <div className="form-actions is-wide">
              {financialErrors.detail ? <p className="inline-error" role="alert">{financialErrors.detail}</p> : <span className="muted-inline">Leave a field empty to remove that target.</span>}
              <button type="submit" className="primary" disabled={savingFinancial}>{savingFinancial ? "Saving…" : "Save financial profile"}</button>
            </div>
          </form>

          <div className="priority-block">
            <span className="side-label">Your priorities</span>
            <p className="muted-line is-small">Money Buddy weighs these when it explains your spending and suggests improvements.</p>
            {priorities.length === 0 ? (
              <p className="muted-line is-small">No priorities chosen yet.</p>
            ) : (
              <div className="chip-row">
                {priorities.map((item) => (
                  <span key={item} className="chip is-removable">
                    {item}
                    <button type="button" aria-label={`Remove priority ${item}`} onClick={() => removePriority(item)}>×</button>
                  </span>
                ))}
              </div>
            )}
            <div className="priority-add">
              <input
                value={newPriority}
                maxLength={40}
                onChange={(e) => setNewPriority(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPriority(newPriority);
                  }
                }}
                placeholder="Add a priority, e.g. Emergency fund"
                aria-label="Add a priority"
              />
              <button type="button" className="ghost-button" disabled={!newPriority.trim() || priorities.length >= 8} onClick={() => addPriority(newPriority)}>
                Add priority
              </button>
            </div>
            <div className="chip-row is-suggestions">
              {PRIORITY_SUGGESTIONS.filter((s) => !priorities.some((p) => p.toLowerCase() === s.toLowerCase())).slice(0, 4).map((s) => (
                <button key={s} type="button" className="chip is-quiet" disabled={priorities.length >= 8} onClick={() => addPriority(s)}>
                  + {s}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* ------------------------------------------------ category budgets */}
      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">Category budgets</span>
            <h3>Limits for each spending category</h3>
          </div>
          <span className="pill">{categories.filter((c) => c.budget).length} of {categories.length} set</span>
        </div>
        <p className="muted-line is-small">
          Leave a limit empty to stop tracking that category. If no monthly expense budget is set above, your overall budget is the
          sum of these category limits.
        </p>
        {budgetError ? <p className="inline-error" role="alert">{budgetError}</p> : null}
        {categories.length === 0 ? (
          <p className="muted-line">No categories yet. Add an expense to create your first category.</p>
        ) : (
          <ul className="cat-budget-list">
            {categories.map((cat) => {
              const draft = budgetDrafts[cat.id] ?? "";
              const dirty = String(draft ?? "") !== String(cat.budget ?? "");
              return (
                <li key={cat.id} className={cat.is_active ? "" : "is-inactive"}>
                  <span className="cat-dot" style={{ background: cat.color }} />
                  <div className="cat-budget-name">
                    <strong>{cat.name}</strong>
                    <small>{cat.is_active ? "Active" : "Inactive"}</small>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={draft}
                    placeholder="No limit"
                    aria-label={`${cat.name} monthly budget`}
                    onChange={(e) => setBudgetDrafts((d) => ({ ...d, [cat.id]: e.target.value }))}
                  />
                  <button type="button" className="ghost-button" disabled={!dirty || savingBudget !== null} onClick={() => saveBudget(cat)}>
                    {savingBudget === cat.id ? "Saving…" : dirty ? "Save" : "Saved"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------ goals */}
      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">Savings goals</span>
            <h3>What you&apos;re saving for</h3>
          </div>
          <div className="goal-summary">
            <span><b>{goals.achieved}</b> achieved</span>
            <span><b>{money(goals.total_saved)}</b> saved of {money(goals.total_target)}</span>
          </div>
        </div>

        {goals.goals.length === 0 ? (
          <p className="muted-line">No goals yet. Add your first goal below — Money Buddy will track progress and mention it in reports.</p>
        ) : (
          <ul className="goal-list">
            {goals.goals.map((goal) => (
              <GoalCard key={goal.id} goal={goal} onChanged={onGoalChanged} notify={showToast} />
            ))}
          </ul>
        )}

        <form className="goal-form" onSubmit={submitGoal} noValidate>
          <span className="side-label">Add a new goal</span>
          <div className="form-grid is-three">
            <Field label="Goal name" error={goalErrors.name}>
              <input value={goalForm.name} maxLength={80} onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="e.g. Emergency fund" />
            </Field>
            <Field label={`Target amount (${profile.currency})`} error={goalErrors.target_amount}>
              <input type="number" min="0.01" step="0.01" inputMode="decimal" value={goalForm.target_amount} onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value })} placeholder="e.g. 100000" />
            </Field>
            <Field label={`Already saved (${profile.currency})`} error={goalErrors.saved_amount} hint="Optional">
              <input type="number" min="0" step="0.01" inputMode="decimal" value={goalForm.saved_amount} onChange={(e) => setGoalForm({ ...goalForm, saved_amount: e.target.value })} placeholder="0" />
            </Field>
            <Field label="Target date" error={goalErrors.target_date} hint="Optional — lets us estimate monthly saving">
              <input type="date" value={goalForm.target_date} onChange={(e) => setGoalForm({ ...goalForm, target_date: e.target.value })} />
            </Field>
            <Field label="Priority" error={goalErrors.priority}>
              <select value={goalForm.priority} onChange={(e) => setGoalForm({ ...goalForm, priority: e.target.value })}>
                {GOAL_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </Field>
            <div className="form-actions goal-form-submit">
              {goalErrors.detail ? <p className="inline-error" role="alert">{goalErrors.detail}</p> : <span />}
              <button type="submit" className="primary" disabled={savingGoal}>
                <SparkIcon width={16} height={16} />
                {savingGoal ? "Adding…" : "Add goal"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* ------------------------------------------------ memory */}
      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">Financial memory</span>
            <h3>What Money Buddy remembers about your money</h3>
          </div>
          <span className="pill">{memories.auto_count} auto · {memories.note_count} your notes</span>
        </div>
        <p className="muted-line is-small">
          Auto memories are rebuilt from your own records whenever your data changes and cannot be edited. Your notes are yours to
          add, edit or delete — Money Buddy reads them, together with your records, when answering your questions.
        </p>

        <form className="note-form" onSubmit={submitNote}>
          <label className="field is-wide">
            <span className="field-label">Add a note to remember</span>
            <textarea rows={2} value={noteForm.content} maxLength={500} onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })} placeholder="e.g. I get paid on the 1st; my rent is due by the 5th. I want to stop ordering food on weekdays." />
          </label>
          <label className="field">
            <span className="field-label">Kind</span>
            <select value={noteForm.kind} onChange={(e) => setNoteForm({ ...noteForm, kind: e.target.value })}>
              {NOTE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Importance</span>
            <select value={noteForm.importance} onChange={(e) => setNoteForm({ ...noteForm, importance: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n} {n === 5 ? "— critical" : n === 1 ? "— nice to know" : ""}</option>
              ))}
            </select>
          </label>
          <div className="form-actions">
            <button type="submit" className="primary" disabled={savingNote}>{savingNote ? "Saving…" : "Remember this"}</button>
          </div>
        </form>
        {noteError ? <p className="inline-error" role="alert">{noteError}</p> : null}

        {memories.memories.length === 0 ? (
          <p className="muted-line">No memories yet. Add a note above or record transactions and they will appear here automatically.</p>
        ) : (
          <ul className="memory-list">
            {memories.memories.map((memory) => (
              <MemoryRow key={memory.id} memory={memory} onChanged={onMemoryChanged} />
            ))}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------ data & account */}
      <div className="profile-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">Your data</span>
              <h3>Export everything</h3>
            </div>
            <span className="pill">Strictly yours</span>
          </div>
          <p className="muted-line is-small">
            Download a complete copy of your SmartSpend account: profile, categories, transactions, goals, memories and saved
            reports. Nothing is shared with other users, and raw voice recordings are never stored.
          </p>
          <div className="export-actions">
            <button type="button" className="ghost-button" disabled={Boolean(exporting)} onClick={() => runExport("json")}>
              <DownloadIcon width={15} height={15} />
              {exporting === "json" ? "Preparing…" : "Export all data (JSON)"}
            </button>
            <button type="button" className="ghost-button" disabled={Boolean(exporting)} onClick={() => runExport("csv")}>
              <DownloadIcon width={15} height={15} />
              {exporting === "csv" ? "Preparing…" : "Export transactions (CSV)"}
            </button>
          </div>
          <p className="inline-note">
            Educational guidance only. SmartSpend does not guarantee investment returns and does not provide professional
            financial advice.
          </p>
        </section>

        <section className="card danger-zone">
          <div className="card-head">
            <div>
              <span className="eyebrow">Danger zone</span>
              <h3>Delete account &amp; data</h3>
            </div>
          </div>
          <p className="muted-line is-small">
            This permanently deletes your account, transactions, categories, goals, memories, reports and saved summaries. It
            cannot be undone. Export your data first if you might want it later.
          </p>
          <form className="delete-form" onSubmit={submitDelete} noValidate>
            <Field label="Current password" error={deleteErrors.password}>
              <input type="password" value={deleteForm.password} autoComplete="current-password" onChange={(e) => setDeleteForm({ ...deleteForm, password: e.target.value })} placeholder="Enter your password" />
            </Field>
            <Field label="Type DELETE to confirm" error={deleteErrors.confirm}>
              <input value={deleteForm.confirm} autoComplete="off" onChange={(e) => setDeleteForm({ ...deleteForm, confirm: e.target.value })} placeholder="DELETE" />
            </Field>
            <div className="form-actions is-wide">
              {deleteErrors.detail ? <p className="inline-error" role="alert">{deleteErrors.detail}</p> : <span />}
              <button type="submit" className="danger-button is-solid" disabled={deleting || !deleteForm.password || deleteForm.confirm.trim().toUpperCase() !== "DELETE"}>
                {deleting ? "Deleting…" : "Permanently delete my account"}
              </button>
            </div>
          </form>
        </section>
      </div>

      <Toast message={toast} />
    </div>
  );
}
