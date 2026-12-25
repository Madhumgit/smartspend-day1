import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { downloadFile } from "../api";
import { analysisDownloadPath, getAlerts, getAnalysis } from "../entries";
import {
  addDaysISO,
  compactMoney,
  isoMonthOf,
  money,
  monthTitle,
  pct,
  prettyDate,
  shiftMonth,
  signedPct,
  todayISO,
  weekStartISO,
} from "../format.js";
import { EmptyState, ProgressBar, Spinner, TrendBadge, useToast, Toast } from "../ui.jsx";
import { DownloadIcon, ReplayIcon, SparkIcon, ChartIcon } from "../icons.jsx";

const CHART = {
  income: "#10b981",
  expense: "#fb7185",
  savings: "#d4af37",
  accent: "#48d8b0",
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

const PIE_COLORS = ["#fb7185", "#d4af37", "#48d8b0", "#7c8cf8", "#f2a65a", "#4fb6e8", "#b18cf2", "#f27d9d", "#34d399", "#e879f9"];

const PRESETS = [
  { id: "this-week", label: "This week" },
  { id: "last-week", label: "Last week" },
  { id: "this-month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "custom", label: "Custom range" },
];

const SEVERITY = {
  critical: "critical",
  warning: "warning",
  info: "info",
  positive: "positive",
};

function statusTone(status) {
  if (status === "over") return "danger";
  if (status === "low") return "warning";
  if (status === "ok") return "good";
  return "neutral";
}

function statusLabel(status) {
  if (status === "over") return "Over budget";
  if (status === "low") return "Near limit";
  if (status === "ok") return "On track";
  return "No limit";
}

function usePeriodQuery(preset, customStart, customEnd, today) {
  return useMemo(() => {
    if (preset === "this-week") return { type: "weekly", anchor: today };
    if (preset === "last-week") return { type: "weekly", anchor: addDaysISO(weekStartISO(today), -7) };
    if (preset === "this-month") return { type: "monthly", month: isoMonthOf(today) };
    if (preset === "last-month") return { type: "monthly", month: shiftMonth(isoMonthOf(today), -1) };
    return { type: "custom", start: customStart, end: customEnd };
  }, [preset, customStart, customEnd, today]);
}

export default function AnalysisPage() {
  const today = todayISO();
  const monthStart = `${isoMonthOf(today)}-01`;
  const [preset, setPreset] = useState("this-month");
  const [customStart, setCustomStart] = useState(monthStart);
  const [customEnd, setCustomEnd] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [alerts, setAlerts] = useState([]);
  const [downloading, setDownloading] = useState("");
  const { toast, show: showToast } = useToast();

  const query = usePeriodQuery(preset, customStart, customEnd, today);
  const queryKey = JSON.stringify(query);
  const customInvalid = preset === "custom" && (!customStart || !customEnd || customEnd < customStart);

  const load = useCallback(
    async (refresh = false) => {
      if (customInvalid) return;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const res = await getAnalysis(JSON.parse(queryKey), refresh);
        setData(res);
      } catch (err) {
        if (refresh) showToast(err.message || "Could not refresh the summary.");
        else {
          setError(err.message || "Could not load this report.");
          setData(null);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey, customInvalid],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    getAlerts()
      .then((res) => setAlerts((res && res.alerts) || []))
      .catch(() => {});
  }, [preset, customStart, customEnd]);

  const download = async (format) => {
    if (downloading) return;
    setDownloading(format);
    try {
      const name = await downloadFile(
        analysisDownloadPath(JSON.parse(queryKey), format),
        `smartspend-report.${format}`,
      );
      showToast(`Downloaded ${name}`);
    } catch (err) {
      showToast(err.message || "The download could not be prepared.");
    } finally {
      setDownloading("");
    }
  };

  const dailyData = useMemo(
    () =>
      ((data && data.daily) || []).map((row) => ({
        ...row,
        income: Number(row.income),
        expense: Number(row.expense),
      })),
    [data],
  );
  const weeklyData = useMemo(
    () =>
      ((data && data.weekly_totals) || []).map((row) => ({
        ...row,
        income: Number(row.income),
        expense: Number(row.expense),
        savings: Number(row.savings),
      })),
    [data],
  );
  const pieData = useMemo(
    () =>
      ((data && data.categories) || []).map((cat, index) => ({
        name: cat.name,
        value: Number(cat.total),
        color: cat.color || PIE_COLORS[index % PIE_COLORS.length],
      })),
    [data],
  );

  const totals = data ? data.totals : null;
  const comparison = (data && data.comparison) || {};
  const previous = (data && data.previous) || { income: "0", expense: "0", net: "0", count: 0 };
  const hasData = Boolean(data && data.has_data);
  const budget = data ? data.budget : null;
  const narrativesSource = data && data.narrative_source;

  return (
    <div className="page-stack">
      <section className="card period-card">
        <div className="period-top">
          <div>
            <span className="eyebrow">AI weekly &amp; monthly analysis</span>
            <h2>{data ? data.label : "Choose a period"}</h2>
            {data ? (
              <p className="period-sub">
                {prettyDate(data.start, { short: true })} – {prettyDate(data.end)} · {totals.count} transaction{totals.count === 1 ? "" : "s"} · compared with {data.previous_label}
              </p>
            ) : (
              <p className="period-sub">Pick a week, month or custom range. Every number is calculated from your own records.</p>
            )}
          </div>
          <div className="period-downloads">
            <span className="download-label">Download report</span>
            <div className="download-row">
              {["md", "csv", "json"].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className="ghost-button"
                  disabled={!data || Boolean(downloading) || customInvalid}
                  onClick={() => download(fmt)}
                >
                  <DownloadIcon width={15} height={15} />
                  {downloading === fmt ? "Preparing…" : fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="period-presets" role="group" aria-label="Report period">
          {PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`preset-btn${preset === item.id ? " is-active" : ""}`}
              aria-pressed={preset === item.id}
              onClick={() => setPreset(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {preset === "custom" ? (
          <div className="period-custom">
            <label>
              <span>Start date</span>
              <input type="date" value={customStart} max={customEnd || today} onChange={(e) => setCustomStart(e.target.value)} />
            </label>
            <label>
              <span>End date</span>
              <input type="date" value={customEnd} min={customStart || undefined} onChange={(e) => setCustomEnd(e.target.value)} />
            </label>
            <p className={`period-custom-hint${customInvalid ? " is-error" : ""}`}>
              {customInvalid
                ? "The end date must be on or after the start date."
                : "Custom ranges can cover up to 366 days. Daily charts and unusual-day flags appear for ranges up to 62 days."}
            </p>
          </div>
        ) : null}
      </section>

      {loading && !data ? (
        <Spinner label="Crunching your numbers…" />
      ) : error ? (
        <EmptyState
          title="We couldn't build this report"
          action={
            <button type="button" className="primary" onClick={() => load(false)}>
              Try again
            </button>
          }
        >
          {error}
        </EmptyState>
      ) : !data ? (
        <EmptyState title="Pick a valid period">
          {customInvalid ? "Fix the dates above to load a report." : "Choose a period above to see your analysis."}
        </EmptyState>
      ) : (
        <>
          <section className="stat-grid" aria-label="Period totals">
            <article className="stat-card tone-green">
              <div className="stat-top">
                <span className="stat-label">Income</span>
              </div>
              <strong className="stat-value">{money(totals.income)}</strong>
              <TrendBadge value={comparison.income_change_percent} goodWhenUp label="vs previous period" />
              <p className="stat-sub">Previous: {money(previous.income)}</p>
            </article>
            <article className="stat-card tone-rose">
              <div className="stat-top">
                <span className="stat-label">Expenses</span>
              </div>
              <strong className="stat-value">{money(totals.expense)}</strong>
              <TrendBadge value={comparison.expense_change_percent} goodWhenUp={false} label="vs previous period" />
              <p className="stat-sub">Previous: {money(previous.expense)}</p>
            </article>
            <article className="stat-card tone-sky">
              <div className="stat-top">
                <span className="stat-label">Net savings</span>
              </div>
              <strong className="stat-value">{money(totals.net)}</strong>
              <TrendBadge value={comparison.savings_change_percent} goodWhenUp label="vs previous period" />
              <p className="stat-sub">Previous: {money(previous.net)}</p>
            </article>
            <article className="stat-card tone-gold">
              <div className="stat-top">
                <span className="stat-label">Savings rate</span>
              </div>
              <strong className="stat-value">{pct(Number(totals.savings_rate))}</strong>
              <span className="stat-sub">
                {Number(totals.income) > 0
                  ? "Share of income you kept"
                  : "No income recorded in this period"}
              </span>
            </article>
          </section>

          <div className="analysis-grid">
            <section className="card narrative-card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">AI summary</span>
                  <h3>What this period says</h3>
                </div>
                <div className="narrative-actions">
                  <span className={`pill${narrativesSource === "sarvam" ? " is-accent" : ""}`}>
                    {narrativesSource === "sarvam" ? "Sarvam AI" : "Deterministic summary"}
                  </span>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => load(true)}
                    disabled={refreshing}
                    title="Rebuild the summary with the latest data"
                  >
                    <ReplayIcon size={15} />
                    {refreshing ? "Refreshing…" : "Refresh summary"}
                  </button>
                </div>
              </div>
              <p className="narrative-text">{data.narrative || "No summary is available for this period yet."}</p>
              {data.llm_error ? (
                <p className="inline-note">
                  Sarvam AI couldn&apos;t be reached for this summary, so the explanation above was written from SmartSpend&apos;s
                  deterministic rules. The numbers are identical either way.
                </p>
              ) : null}
              {narrativesSource !== "sarvam" && !data.llm_error ? (
                <p className="inline-note">
                  Summaries are written by Sarvam AI when <code>SARVAM_API_KEY</code> is configured in <code>backend/.env</code>.
                  Until then, the explanation is assembled from the verified observations below.
                </p>
              ) : null}
              <div className="narrative-actions">
                <Link to="/expenses" className="ghost-link is-small">
                  <SparkIcon width={15} height={15} />
                  Ask Money Buddy a follow-up question on the Expenses page
                </Link>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Side by side</span>
                  <h3>This period vs previous</h3>
                </div>
              </div>
              <ul className="compare-list">
                {[
                  { label: "Income", now: totals.income, before: previous.income, tone: "good", goodUp: true, change: comparison.income_change_percent },
                  { label: "Expenses", now: totals.expense, before: previous.expense, tone: "bad", goodUp: false, change: comparison.expense_change_percent },
                  { label: "Net savings", now: totals.net, before: previous.net, tone: "gold", goodUp: true, change: comparison.savings_change_percent },
                ].map((row) => (
                  <li key={row.label}>
                    <div className="compare-line">
                      <strong>{row.label}</strong>
                      <span className="compare-values">
                        {money(row.now)} <small>vs {money(row.before)}</small>
                      </span>
                    </div>
                    <TrendBadge value={row.change} goodWhenUp={row.goodUp} label="change" />
                  </li>
                ))}
              </ul>
              {data.highest_category || data.lowest_category ? (
                <div className="category-highlights">
                  {data.highest_category ? (
                    <div className="highlight-box is-high">
                      <span className="side-label">Highest spending category</span>
                      <strong>{data.highest_category.name}</strong>
                      <small>
                        {money(data.highest_category.total)} · {pct(Number(data.highest_category.share))} of expenses
                      </small>
                    </div>
                  ) : null}
                  {data.lowest_category ? (
                    <div className="highlight-box is-low">
                      <span className="side-label">Lowest spending category</span>
                      <strong>{data.lowest_category.name}</strong>
                      <small>
                        {money(data.lowest_category.total)} · {pct(Number(data.lowest_category.share))} of expenses
                      </small>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>

          {!hasData ? (
            <section className="card">
              <EmptyState icon={<ChartIcon width={26} height={26} />} title="No transactions in this period">
                Nothing was recorded between {prettyDate(data.start, { short: true })} and {prettyDate(data.end)}. Try another
                period, or add an expense on the Expenses page — reports update automatically.
              </EmptyState>
            </section>
          ) : (
            <>
              {dailyData.length > 0 ? (
                <div className="analysis-grid is-two-one">
                  <section className="card chart-card">
                    <div className="card-head">
                      <div>
                        <span className="eyebrow">Daily trend</span>
                        <h3>Income and spending by day</h3>
                      </div>
                      <div className="legend">
                        <span><i style={{ background: CHART.income }} />Income</span>
                        <span><i style={{ background: CHART.expense }} />Expenses</span>
                      </div>
                    </div>
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={dailyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={1}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                          <XAxis dataKey="day" tick={CHART.tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                          <YAxis tick={CHART.tick} axisLine={false} tickLine={false} tickFormatter={(v) => compactMoney(v)} width={56} />
                          <Tooltip
                            contentStyle={CHART.tooltip}
                            cursor={{ fill: "var(--hover)" }}
                            labelFormatter={(day, payload) => {
                              const row = payload && payload[0] && payload[0].payload;
                              return row ? `${prettyDate(row.date, { weekday: true, short: true })}` : `Day ${day}`;
                            }}
                            formatter={(value, name) => [money(value), name === "income" ? "Income" : "Expenses"]}
                          />
                          <Bar dataKey="income" fill={CHART.income} radius={[4, 4, 0, 0]} maxBarSize={14} />
                          <Bar dataKey="expense" fill={CHART.expense} radius={[4, 4, 0, 0]} maxBarSize={14} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="card chart-card">
                    <div className="card-head">
                      <div>
                        <span className="eyebrow">Where it went</span>
                        <h3>Category breakdown</h3>
                      </div>
                    </div>
                    {pieData.length === 0 ? (
                      <p className="muted-line">No expenses recorded in this period.</p>
                    ) : (
                      <>
                        <div className="chart-box">
                          <ResponsiveContainer width="100%" height={220}>
                            <PieChart>
                              <Pie
                                data={pieData}
                                dataKey="value"
                                nameKey="name"
                                innerRadius={58}
                                outerRadius={90}
                                paddingAngle={2}
                                stroke="var(--surface-solid)"
                                strokeWidth={2}
                              >
                                {pieData.map((entry, index) => (
                                  <Cell key={entry.name} fill={entry.color || PIE_COLORS[index % PIE_COLORS.length]} />
                                ))}
                              </Pie>
                              <Tooltip contentStyle={CHART.tooltip} formatter={(value, name) => [money(value), name]} />
                              <Legend
                                verticalAlign="bottom"
                                iconType="circle"
                                iconSize={8}
                                formatter={(value) => <span style={{ color: "var(--text-soft)", fontSize: 12 }}>{value}</span>}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <ul className="cat-list is-compact">
                          {data.categories.map((cat, index) => (
                            <li key={cat.category_id}>
                              <span className="cat-dot" style={{ background: cat.color || PIE_COLORS[index % PIE_COLORS.length] }} />
                              <div className="cat-info">
                                <div className="cat-line">
                                  <strong>{cat.name}</strong>
                                  <span>{money(cat.total)}</span>
                                </div>
                                <ProgressBar value={Number(cat.share)} tone="accent" />
                                <small>
                                  {pct(Number(cat.share))} of spending · {cat.count} transaction{cat.count === 1 ? "" : "s"}
                                  {cat.budget ? ` · budget ${money(cat.budget)} (${statusLabel(cat.status)})` : ""}
                                </small>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                </div>
              ) : (
                <section className="card">
                  <p className="muted-line">
                    Daily charts are available for weekly reports, monthly reports and custom ranges up to 62 days. The totals,
                    categories and observations below still cover the full range.
                  </p>
                </section>
              )}

              {weeklyData.length > 0 ? (
                <section className="card chart-card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Weekly trend</span>
                      <h3>Income, spending and savings by week</h3>
                    </div>
                    <div className="legend">
                      <span><i style={{ background: CHART.income }} />Income</span>
                      <span><i style={{ background: CHART.expense }} />Expenses</span>
                      <span><i style={{ background: CHART.savings }} />Savings</span>
                    </div>
                  </div>
                  <div className="chart-box">
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={weeklyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                        <XAxis dataKey="label" tick={CHART.tick} axisLine={false} tickLine={false} />
                        <YAxis tick={CHART.tick} axisLine={false} tickLine={false} tickFormatter={(v) => compactMoney(v)} width={56} />
                        <Tooltip
                          contentStyle={CHART.tooltip}
                          cursor={{ fill: "var(--hover)" }}
                          formatter={(value, name) => [money(value), name === "income" ? "Income" : name === "expense" ? "Expenses" : "Savings"]}
                        />
                        <Bar dataKey="income" fill={CHART.income} radius={[6, 6, 0, 0]} maxBarSize={30} />
                        <Bar dataKey="expense" fill={CHART.expense} radius={[6, 6, 0, 0]} maxBarSize={30} />
                        <Bar dataKey="savings" fill={CHART.savings} radius={[6, 6, 0, 0]} maxBarSize={30} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              ) : null}

              <div className="analysis-grid">
                <section className="card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Observations</span>
                      <h3>What the numbers show</h3>
                    </div>
                  </div>
                  {(data.observations || []).length === 0 ? (
                    <p className="muted-line">No observations for this period.</p>
                  ) : (
                    <ul className="dot-list">
                      {data.observations.map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Suggestions</span>
                      <h3>Improvement opportunities</h3>
                    </div>
                  </div>
                  {(data.improvement_opportunities || []).length === 0 ? (
                    <p className="muted-line">
                      Nothing specific to change right now. Keep recording expenses so suggestions stay relevant.
                    </p>
                  ) : (
                    <ul className="tip-list">
                      {data.improvement_opportunities.map((line, index) => (
                        <li key={index}>
                          <span className="tip-num">{index + 1}</span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {budget ? (
                <section className="card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Budget performance</span>
                      <h3>{budget.monthly_budget ? `Monthly budget · ${monthTitle(budget.month)}` : `Category budgets · ${monthTitle(budget.month)}`}</h3>
                    </div>
                    {budget.monthly_budget ? (
                      <span className={`pill is-${statusTone(budget.status)}`}>{statusLabel(budget.status)}</span>
                    ) : (
                      <span className="pill">No budget set</span>
                    )}
                  </div>
                  {budget.monthly_budget ? (
                    <div className="budget-summary">
                      <div className="budget-summary-line">
                        <strong>{money(budget.month_spend)}</strong>
                        <span>
                          spent of {money(budget.monthly_budget)} ·{" "}
                          {Number(budget.budget_remaining) < 0
                            ? `${money(Math.abs(Number(budget.budget_remaining)))} over`
                            : `${money(budget.budget_remaining)} left`}
                        </span>
                      </div>
                      <ProgressBar value={Number(budget.budget_used_percent)} tone={statusTone(budget.status)} height />
                      <small className="budget-source">
                        {budget.budget_source === "profile"
                          ? "Based on the monthly budget in your profile."
                          : "Based on the sum of your category budgets."}
                      </small>
                    </div>
                  ) : (
                    <p className="muted-line">
                      Set a monthly budget or category limits in your <Link to="/profile" className="inline-link">profile</Link> to see budget performance here.
                    </p>
                  )}
                  {budget.categories.some((c) => c.budget) ? (
                    <ul className="budget-list is-grid">
                      {budget.categories
                        .filter((c) => c.budget)
                        .map((cat) => (
                          <li key={cat.id} className={`budget-row is-${statusTone(cat.status)}`}>
                            <div className="budget-line">
                              <span className="cat-dot" style={{ background: cat.color }} />
                              <strong>{cat.name}</strong>
                              <span className="budget-figures">
                                {money(cat.spent)} of {money(cat.budget)}
                              </span>
                            </div>
                            <ProgressBar value={Number(cat.used_percent)} tone={statusTone(cat.status)} />
                            <small>
                              {cat.status === "over"
                                ? `${money(Math.abs(Number(cat.remaining)))} over limit`
                                : `${money(cat.remaining)} left · ${pct(Number(cat.used_percent))} used`}
                            </small>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </section>
              ) : null}

              <div className="analysis-grid">
                <section className="card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Watch-outs</span>
                      <h3>Unusual spending</h3>
                    </div>
                  </div>
                  {(data.unusual_days || []).length === 0 && (data.unusual_transactions || []).length === 0 ? (
                    <p className="muted-line">
                      No unusual spending detected in this period. SmartSpend flags days far above your typical daily spend and
                      single transactions several times your typical expense.
                    </p>
                  ) : (
                    <>
                      {(data.unusual_days || []).length > 0 ? (
                        <>
                          <span className="side-label">Unusually high spending days</span>
                          <ul className="flag-list">
                            {data.unusual_days.map((day) => (
                              <li key={day.date}>
                                <strong>{prettyDate(day.date, { short: true })}</strong>
                                <span className="flag-amount">{money(day.amount)}</span>
                                <small>{day.reason}</small>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {(data.unusual_transactions || []).length > 0 ? (
                        <>
                          <span className="side-label">Unusually large transactions</span>
                          <ul className="flag-list">
                            {data.unusual_transactions.map((tx) => (
                              <li key={`${tx.id}-${tx.date}`}>
                                <strong>
                                  {tx.category}
                                  {tx.description ? ` · ${tx.description}` : ""}
                                </strong>
                                <span className="flag-amount">{money(tx.amount)}</span>
                                <small>
                                  {prettyDate(tx.date, { short: true })} — {tx.reason}
                                </small>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </>
                  )}
                </section>

                <section className="card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">Habits</span>
                      <h3>Recurring patterns</h3>
                    </div>
                  </div>
                  {(data.recurring || []).length === 0 ? (
                    <p className="muted-line">
                      No steady category patterns were detected between this period and the previous one.
                    </p>
                  ) : (
                    <ul className="flag-list">
                      {data.recurring.map((item) => (
                        <li key={item.category}>
                          <strong>{item.category}</strong>
                          <span className="flag-amount">{money(item.amount)}</span>
                          <small>
                            {item.detail} ({signedPct(Number(item.change_percent), 0)} vs {money(item.previous_amount)})
                          </small>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(data.top_transactions || []).length > 0 ? (
                    <>
                      <span className="side-label">Largest transactions in this period</span>
                      <ul className="tx-list is-compact">
                        {data.top_transactions.map((tx) => (
                          <li key={tx.id}>
                            <div className="tx-info">
                              <strong>{tx.description || tx.category}</strong>
                              <small>
                                {tx.category} · {prettyDate(tx.date, { short: true })}
                              </small>
                            </div>
                            <span className="tx-amount is-expense">−{money(tx.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </section>
              </div>
            </>
          )}

          <section className="card">
            <div className="card-head">
              <div>
                <span className="eyebrow">Proactive signals</span>
                <h3>Alerts and why they appeared</h3>
              </div>
              <span className="pill">{alerts.length ? `${alerts.length} active` : "All quiet"}</span>
            </div>
            {alerts.length === 0 ? (
              <p className="muted-line">Nothing needs your attention right now — no budget overruns or unusual changes.</p>
            ) : (
              <ul className="alert-list">
                {alerts.map((alert) => (
                  <li key={alert.id} className={`alert-item is-${SEVERITY[alert.severity] || "info"}`}>
                    <div className="alert-main">
                      <div className="alert-title-row">
                        <span className="alert-badge">
                          {alert.severity === "critical"
                            ? "Urgent"
                            : alert.severity === "warning"
                              ? "Heads up"
                              : alert.severity === "positive"
                                ? "Good news"
                                : "Note"}
                        </span>
                        <strong>{alert.title}</strong>
                      </div>
                      <p>{alert.message}</p>
                      <small>
                        <b>Why this appears:</b> {alert.reason}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card disclaimer-card">
            <strong>About this analysis</strong>
            <p>
              SmartSpend computes every figure from the transactions you recorded. The written summary is produced by Sarvam AI
              from those verified figures and your own records only — it never invents amounts. Reports refresh automatically when
              you add, edit or delete a transaction. This is educational information, not professional financial advice, and no
              investment returns are guaranteed.
            </p>
          </section>
        </>
      )}
      <Toast message={toast} />
    </div>
  );
}
