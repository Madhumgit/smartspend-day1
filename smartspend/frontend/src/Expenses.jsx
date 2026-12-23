import { useEffect, useState } from "react";
import { api } from "./api";

const today = () => new Date().toLocaleDateString("en-CA");

export default function Expenses({ onLogout }) {
  const [cats, setCats] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ type: "expense", amount: "", category: "", date: today(), description: "" });
  const [newCat, setNewCat] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const load = async () => {
    setCats(await api("/categories/"));
    setItems(await api("/transactions/"));
  };
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  async function save(e) {
    e.preventDefault();
    try {
      if (!form.category) throw new Error("Choose a category.");
      await api("/transactions/", form);
      setForm({ ...form, amount: "", description: "" });
      setError("");
      await load();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) { setError(err.message); }
  }

  async function addCategory(e) {
    e.preventDefault();
    try {
      const c = await api("/categories/", { name: newCat });
      setCats([...cats, c]);
      setForm({ ...form, category: c.id });
      setNewCat("");
      setError("");
    } catch (err) { setError(err.message); }
  }

  return (
    <main className="screen">
      <header><h1>Overview</h1><button className="link" onClick={onLogout}>Log out</button></header>
      <form onSubmit={save}>
        <label>Type
          <select value={form.type} onChange={set("type")}>
            <option value="expense">Expense</option><option value="income">Income</option>
          </select>
        </label>
        <label>Amount (₹)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} required /></label>
        <label>Category
          <select value={form.category} onChange={set("category")}>
            <option value="">Choose one</option>
            {cats.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Date<input type="date" value={form.date} onChange={set("date")} required /></label>
        <label>Description<input value={form.description} onChange={set("description")} maxLength="200" /></label>
        <button className="primary">Add transaction</button>
      </form>
      <form className="inline" onSubmit={addCategory}>
        <input aria-label="New category name" placeholder="New category, e.g. Pet Care" value={newCat}
          onChange={(e) => setNewCat(e.target.value)} required maxLength="40" />
        <button>Add</button>
      </form>
      <p className="error" role="alert">{error}</p>
      <h2>Recent transactions</h2>
      {items.length === 0 && <p>No entries yet. Add your first one above.</p>}
      <ul>
        {items.map((t) => (
          <li key={t.id}>
            <span>{t.description || t.category_name}<small>{t.category_name}, {t.date}</small></span>
            <strong>{t.type === "income" ? "+" : ""}₹{t.amount}</strong>
          </li>
        ))}
      </ul>
      {saved && <div className="toast" role="status">₹ Saved!</div>}
    </main>
  );
}
