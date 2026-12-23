import { useEffect, useState } from "react";
import { api } from "./api";

const today = () => {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

export default function Expenses({ onLogout }) {
  const [cats, setCats] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ type: "expense", amount: "" });
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const load = async () => {
    const [categories, transactions] = await Promise.all([
      api("/categories/"),
      api("/transactions/"),
    ]);
    setCats(categories);
    setItems(transactions);
  };
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  async function save(e) {
    e.preventDefault();
    try {
      let category = cats.find((item) => item.is_active) || cats[0];
      if (!category) {
        category = await api("/categories/", { name: "General" });
        setCats([category]);
      }
      await api("/transactions/", {
        ...form,
        category: category.id,
        date: today(),
      });
      setForm({ ...form, amount: "" });
      setError("");
      await load();
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) { setError(err.message); }
  }

  return (
    <main className="screen expense-screen">
      <header className="expense-header">
        <div><span className="eyebrow">SMARTSPEND</span><h1>Track your money</h1></div>
        <button className="link" onClick={onLogout}>Log out</button>
      </header>
      <section className="transaction-card">
        <div className="card-heading">
          <span className="card-icon" aria-hidden="true">₹</span>
          <div><h2>New transaction</h2><p>Every little step adds up.</p></div>
        </div>
        <form className="transaction-form" onSubmit={save}>
          <label>Transaction type
          <select value={form.type} onChange={set("type")}>
            <option value="expense">Expense</option><option value="income">Income</option>
          </select>
          </label>
          <label>Amount
            <div className="amount-field"><span aria-hidden="true">₹</span>
              <input type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00"
                value={form.amount} onChange={set("amount")} required />
            </div>
          </label>
          <button className="primary">Save transaction <span aria-hidden="true">→</span></button>
        </form>
      </section>
      <p className="error" role="alert">{error}</p>
      <section className="recent-section">
        <div className="recent-heading"><h2>Recent transactions</h2><span>{items.length} saved</span></div>
        {items.length === 0 && <p>No entries yet. Add your first one above.</p>}
        <ul>
          {items.map((t) => (
            <li key={t.id}>
              <span>{t.description || t.category_name}<small>{t.category_name}, {t.date}</small></span>
              <strong>{t.type === "income" ? "+" : ""}₹{t.amount}</strong>
            </li>
          ))}
        </ul>
      </section>
      {saved && <div className="toast" role="status">₹ Saved!</div>}
    </main>
  );
}
