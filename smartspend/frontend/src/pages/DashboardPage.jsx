import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDashboard } from "../entries";
import { useAssistant } from "../AssistantContext.jsx";
import { compactMoney, money, pct, prettyDate, todayISO } from "../format.js";
import { EmptyState, ProgressBar, Spinner, TrendBadge, useDataRefresh } from "../ui.jsx";
import { ChartIcon, SparkIcon, WalletIcon } from "../icons.jsx";

const CHART = {
  income: "#10b981",
  expense: "#fb7185",
  savings: "#d4af37",
  grid: "var(--grid)",
  tick: { fill: "var(--muted)", fontSize: 11 },
  tooltip: {
    background: "var(--surface-solid)",
    border: "1px solid var(--line-strong)",
    borderRadius: 12,
    color: "var(--text)",
    fontSize: 12,
    boxShadow: "var(--shadow)",
  },
};

const SEVERITY = {
  critical: { label: "Urgent", tone: "critical" },
  warning: { label: "Heads up", tone: "warning" },
  info: { label: "Note", tone: "info" },
  positive: { label: "Good news", tone: "positive" },
};

const INSIGHT_PAGES = { dashboard: "/dashboard", analysis: "/analysis", profile: "/profile", expenses: "/expenses" };

function trendTone(status) {
  if (status === "over") return "danger";
  if (status === "low") return "warning";
  if (status === "ok") return "good";
  return "neutral";
}

function StatCard({ label, value, sub, tone = "default", badge, icon }) {
  return (
    <article className={`stat-card tone-${tone}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon ? <span className="stat-icon">{icon}</span> : null}
      </div>
      <strong className="stat-value">{value}</strong>
      {badge}
      {sub ? <p className="stat-sub">{sub}</p> : null}
    </article>
  );
}

export default function DashboardPage() {
  const assistant = useAssistant();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getDashboard()
      .then((res) => {
        setData(res);
        setError("");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useDataRefresh(load);

  if (loading && !data) return <Spinner label="Gathering your money picture…" />;
  if (error && !data) {
    return (
      <EmptyState title="We couldn't load your dashboard" action={<button type="button" className="primary" onClick={load}>Try again</button>}>
        {error}
      </EmptyState>
    );
  }
  if (!data) return null;

  const { totals, comparison, budget, categories, monthly_trend: monthlyTrend, daily_spending_this_month: daily, goals, insights, recent_transactions: recent, user } = data;
  const hasData = data.has_data;
  const monthTrend = monthlyTrend.map((row) => ({ ...row, income: Number(row.income), expense: Number(row.expense), savings: Number(row.savings) }));
  const dailyData = daily.map((row) => ({ ...row, income: Number(row.income), expense: Number(row.expense) }));
  const budgetTone = budget.status === "over" ? "danger" : budget.status === "low" ? "warning" : "good";
  const budgetUsed = budget.budget_used_percent !== null && budget.budget_used_percent !== undefined ? Number(budget.budget_used_percent) : null;
  const overBudget = budget.budget_remaining !== null && Number(budget.budget_remaining) < 0;

  return (
    <div className="page-stack">
      <section className="hero-card">
        <div className="hero-copy">
          <span className="eyebrow">{data.month_label} · {prettyDate(todayISO())}</span>
          <h2>Hello {user.name}, here&apos;s your money at a glance.</h2>
          <p>
            Every number below is calculated from the transactions you recorded. Ask Money Buddy to explain anything,
            or tell it an expense in plain language.
          </p>
          <div className="hero-actions">
            <button type="button" className="primary" onClick={() => assistant.openPanel()}>
              <SparkIcon width={18} height={18} />
              Ask Money Buddy
            </button>
            <Link to="/expenses" className="secondary">
              <WalletIcon width={18} height={18} />
              Add an expense
            </Link>
            <Link to="/analysis" className="ghost-link">
              <ChartIcon width={18} height={18} />
              Open AI analysis
            </Link>
          </div>
        </div>
        <div className="hero-budget">
          <span className="side-label">Monthly budget</span>
          {budget.monthly_budget ? (
            <>
              <strong className="hero-budget-value">{money(budget.monthly_budget)}</strong>
              <span className="hero-budget-sub">
                {money(budget.month_spend)} spent · {overBudget ? `${money(Math.abs(Number(budget.budget_remaining)))} over` : `${money(budget.budget_remaining)} left`}
              </span>
              <ProgressBar value={budgetUsed || 0} tone={budgetTone} height />
              <span className="hero-budget-meta">
                {budgetUsed !== null ? `${pct(budgetUsed)} used` : "No spending yet"} · {budget.budget_source === "profile" ? "from your profile" : "sum of category budgets"}
              </span>
            </>
          ) : (
            <>
              <strong className="hero-budget-value">Not set</strong>
              <span className="hero-budget-sub">Set a monthly budget in your profile and Money Buddy will track it for you.</span>
              <Link to="/profile" className="small-link">Set budget in Profile →</Link>
            </>
          )}
        </div>
      </section>

      {!hasData ? (
        <section className="card onboard-card">
          <EmptyState
            icon={<WalletIcon width={26} height={26} />}
            title="No transactions yet"
            action={
              <Link to="/expenses" className="primary as-button">
                Add your first expense
              </Link>
            }
          >
            Start by recording one expense or income on the Expenses page — or open Money Buddy and say
            &ldquo;500 on food via UPI&rdquo;. Your dashboard, calendar and reports build themselves from there.
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="stat-grid" aria-label="Monthly overview">
            <StatCard
              label="Total balance"
              value={money(totals.total_balance)}
              tone="gold"
              sub="All recorded income minus expenses"
              icon={<WalletIcon width={18} height={18} />}
            />
            <StatCard
              label={`Income · ${data.month_label}`}
              value={money(totals.total_income)}
              tone="green"
              badge={<TrendBadge value={comparison.income_change_percent} goodWhenUp label="vs last month" />}
              sub={`Previous: ${money(comparison.previous_income)}`}
            />
            <StatCard
              label={`Expenses · ${data.month_label}`}
              value={money(totals.total_expenses)}
              tone="rose"
              badge={<TrendBadge value={comparison.expense_change_percent} goodWhenUp={false} label="vs last month" />}
              sub={`Previous: ${money(comparison.previous_expense)}`}
            />
            <StatCard
              label="Net savings"
              value={money(totals.available_savings)}
              tone="sky"
              badge={<TrendBadge value={comparison.savings_change_percent} goodWhenUp label="vs last month" />}
              sub={`Savings rate ${pct(totals.savings_rate)} · previous ${money(comparison.previous_savings)}`}
            />
          </section>

          <div className="dash-grid">
            <section className="card chart-card span-2">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Six-month view</span>
                  <h3>Income vs expenses</h3>
                </div>
                <div className="legend">
                  <span><i style={{ background: CHART.income }} />Income</span>
                  <span><i style={{ background: CHART.expense }} />Expenses</span>
                  <span><i style={{ background: CHART.savings }} />Savings</span>
                </div>
              </div>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={monthTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                    <XAxis dataKey="label" tick={CHART.tick} axisLine={false} tickLine={false} />
                    <YAxis tick={CHART.tick} axisLine={false} tickLine={false} tickFormatter={(v) => compactMoney(v)} width={58} />
                    <Tooltip contentStyle={CHART.tooltip} formatter={(value, name) => [money(value), name === "income" ? "Income" : name === "expense" ? "Expenses" : "Savings"]} cursor={{ fill: "var(--hover)" }} />
                    <Bar dataKey="income" fill={CHART.income} radius={[6, 6, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="expense" fill={CHART.expense} radius={[6, 6, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="savings" fill={CHART.savings} radius={[6, 6, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card chart-card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">{data.month_label}</span>
                  <h3>Daily spending</h3>
                </div>
                <span className="pill">{money(totals.monthly_spending)} this month</span>
              </div>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={dailyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dashDaily" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={CHART.expense} stopOpacity={0.45} />
                        <stop offset="100%" stopColor={CHART.expense} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                    <XAxis dataKey="day" tick={CHART.tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
                    <YAxis tick={CHART.tick} axisLine={false} tickLine={false} tickFormatter={(v) => compactMoney(v)} width={54} />
                    <Tooltip contentStyle={CHART.tooltip} labelFormatter={(day) => `Day ${day}`} formatter={(value) => [money(value), "Spent"]} />
                    <Area type="monotone" dataKey="expense" stroke={CHART.expense} strokeWidth={2.4} fill="url(#dashDaily)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="dash-grid">
            <section className="card span-2">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Proactive signals</span>
                  <h3>Worth your attention</h3>
                </div>
                <span className="pill">{insights.length ? `${insights.length} alert${insights.length === 1 ? "" : "s"}` : "All quiet"}</span>
              </div>
              {insights.length === 0 ? (
                <p className="muted-line">
                  Nothing unusual to flag right now — no budget overruns, no sharp changes, no goals falling behind.
                </p>
              ) : (
                <ul className="alert-list">
                  {insights.map((alert) => {
                    const info = SEVERITY[alert.severity] || SEVERITY.info;
                    return (
                      <li key={alert.id} className={`alert-item is-${info.tone}`}>
                        <div className="alert-main">
                          <div className="alert-title-row">
                            <span className="alert-badge">{info.label}</span>
                            <strong>{alert.title}</strong>
                          </div>
                          <p>{alert.message}</p>
                          <small><b>Why this appears:</b> {alert.reason}</small>
                        </div>
                        {alert.page && INSIGHT_PAGES[alert.page] ? (
                          <Link to={INSIGHT_PAGES[alert.page]} className="alert-link">Open</Link>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">{data.month_label}</span>
                  <h3>Where your money went</h3>
                </div>
              </div>
              {categories.length === 0 ? (
                <p className="muted-line">No expenses recorded this month yet.</p>
              ) : (
                <ul className="cat-list">
                  {categories.map((cat) => (
                    <li key={cat.category_id}>
                      <span className="cat-dot" style={{ background: cat.color }} />
                      <div className="cat-info">
                        <div className="cat-line">
                          <strong>{cat.name}</strong>
                          <span>{money(cat.total)}</span>
                        </div>
                        <ProgressBar value={Number(cat.share)} tone="accent" />
                        <small>{pct(Number(cat.share))} of spending · {cat.count} transaction{cat.count === 1 ? "" : "s"}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="dash-grid">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Budgets</span>
                  <h3>Category limits</h3>
                </div>
                <Link to="/profile" className="small-link">Edit budgets</Link>
              </div>
              {budget.categories.filter((c) => c.budget).length === 0 ? (
                <p className="muted-line">No category limits set yet. Add them in Profile to track each envelope.</p>
              ) : (
                <ul className="budget-list">
                  {budget.categories.filter((c) => c.budget).map((cat) => (
                    <li key={cat.id} className={`budget-row is-${trendTone(cat.status)}`}>
                      <div className="budget-line">
                        <span className="cat-dot" style={{ background: cat.color }} />
                        <strong>{cat.name}</strong>
                        <span className="budget-figures">{money(cat.spent)} of {money(cat.budget)}</span>
                      </div>
                      <ProgressBar value={Number(cat.used_percent)} tone={trendTone(cat.status)} />
                      <small>
                        {cat.status === "over"
                          ? `${money(Math.abs(Number(cat.remaining)))} over limit`
                          : `${money(cat.remaining)} left · ${pct(Number(cat.used_percent))} used`}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Goals</span>
                  <h3>Savings goals</h3>
                </div>
                <Link to="/profile" className="small-link">Manage goals</Link>
              </div>
              {goals.goals.length === 0 ? (
                <p className="muted-line">No goals yet. Add one in Profile — Money Buddy will include it in reports and answers.</p>
              ) : (
                <ul className="goal-mini-list">
                  {goals.goals.slice(0, 3).map((goal) => (
                    <li key={goal.id}>
                      <div className="budget-line">
                        <strong>{goal.name}</strong>
                        <span className="budget-figures">{money(goal.saved_amount)} / {money(goal.target_amount)}</span>
                      </div>
                      <ProgressBar value={Number(goal.percent)} tone={goal.achieved ? "good" : "gold"} />
                      <small>
                        {goal.achieved
                          ? "Achieved — well done!"
                          : `${money(goal.remaining)} to go${goal.required_monthly ? ` · save ~${money(goal.required_monthly)}/month to stay on track` : ""}`}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Latest</span>
                  <h3>Recent transactions</h3>
                </div>
                <Link to="/expenses" className="small-link">Calendar →</Link>
              </div>
              {recent.length === 0 ? (
                <p className="muted-line">Nothing recorded yet.</p>
              ) : (
                <ul className="tx-list">
                  {recent.map((tx) => (
                    <li key={tx.id}>
                      <span className="cat-dot" style={{ background: tx.category_color || "var(--accent)" }} />
                      <div className="tx-info">
                        <strong>{tx.description || tx.category}</strong>
                        <small>{tx.category} · {prettyDate(tx.date, { short: true })}</small>
                      </div>
                      <span className={`tx-amount is-${tx.type}`}>
                        {tx.type === "income" ? "+" : "−"}{money(tx.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
