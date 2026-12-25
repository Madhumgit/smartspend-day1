/** Formatting helpers shared by every page. Currency is a display preference. */
const SYMBOLS = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$" };
const CURRENCY_KEY = "smartspend_currency";

let activeCurrency = "INR";
try {
  const saved = localStorage.getItem(CURRENCY_KEY);
  if (saved && SYMBOLS[saved]) activeCurrency = saved;
} catch {
  /* storage unavailable */
}

export const CURRENCY_CHOICES = [
  { code: "INR", label: "Indian Rupee (₹)" },
  { code: "USD", label: "US Dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "AED", label: "UAE Dirham (AED)" },
  { code: "SGD", label: "Singapore Dollar (S$)" },
];

export function getCurrency() {
  return activeCurrency;
}

export function setCurrency(code) {
  if (!SYMBOLS[code]) return;
  activeCurrency = code;
  try {
    localStorage.setItem(CURRENCY_KEY, code);
  } catch {
    /* ignore */
  }
}

export function currencySymbol(code = activeCurrency) {
  return SYMBOLS[code] || "₹";
}

export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function money(value, { currency = activeCurrency, sign = false } = {}) {
  const n = num(value);
  const symbol = currencySymbol(currency);
  const digits = Math.abs(n % 1) > 0.004 ? 2 : 0;
  const text = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
  const prefix = n < 0 ? "-" : sign && n > 0 ? "+" : "";
  return `${prefix}${symbol}${text}`;
}

export function compactMoney(value, currency = activeCurrency) {
  const n = num(value);
  const symbol = currencySymbol(currency);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const trim = (x) => x.toFixed(x >= 100 || Number.isInteger(x) ? 0 : 1).replace(/\.0$/, "");
  if (currency === "INR") {
    if (abs >= 10000000) return `${sign}${symbol}${trim(abs / 10000000)}Cr`;
    if (abs >= 100000) return `${sign}${symbol}${trim(abs / 100000)}L`;
    if (abs >= 1000) return `${sign}${symbol}${trim(abs / 1000)}k`;
    return money(n, { currency });
  }
  if (abs >= 1000000000) return `${sign}${symbol}${trim(abs / 1000000000)}B`;
  if (abs >= 1000000) return `${sign}${symbol}${trim(abs / 1000000)}M`;
  if (abs >= 1000) return `${sign}${symbol}${trim(abs / 1000)}K`;
  return money(n, { currency });
}

export function pct(value, digits = 0) {
  return `${num(value).toFixed(digits)}%`;
}

export function signedPct(value, digits = 0) {
  if (value === null || value === undefined || value === "") return "—";
  const n = num(value);
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

export function todayISO() {
  const now = new Date();
  return isoDate(now);
}

export function isoDate(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function parseISO(iso) {
  return new Date(`${iso}T12:00:00`);
}

export function addDaysISO(iso, days) {
  const date = parseISO(iso);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

export function isoMonthOf(isoOrDate) {
  if (typeof isoOrDate === "string") return isoOrDate.slice(0, 7);
  return isoDate(isoOrDate).slice(0, 7);
}

export function shiftMonth(monthIso, delta) {
  const [year, month] = monthIso.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthTitle(monthIso) {
  const [year, month] = monthIso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
}

export function prettyDate(iso, { weekday = false, short = false } = {}) {
  if (!iso) return "";
  const date = typeof iso === "string" ? parseISO(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", {
    ...(weekday ? { weekday: "long" } : {}),
    day: "numeric",
    month: short ? "short" : "long",
    year: "numeric",
  }).format(date);
}

/** Monday-based week start for an ISO date. */
export function weekStartISO(iso) {
  const date = parseISO(iso);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return isoDate(date);
}

export function greetingWord(hour = new Date().getHours()) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export const PAYMENT_LABELS = {
  "": "Not specified",
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  netbanking: "Net banking",
  wallet: "Wallet",
  other: "Other",
};

export function paymentLabel(value) {
  return PAYMENT_LABELS[value || ""] || value || "Not specified";
}

export const INTENT_LABELS = {
  greeting: "Greeting",
  calculator: "Calculator",
  add_transaction: "Expense draft",
  analysis: "Analysis",
  spending_query: "Money lookup",
  budget: "Budget",
  goals: "Goals",
  literacy: "Money guide",
  unsafe: "Blocked request",
  unknown: "Answer",
};

export function initialsOf(name = "") {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) return "S";
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 1).toUpperCase();
}

export function errorList(err) {
  if (!err) return [];
  return Object.entries(err).flatMap(([field, value]) =>
    (Array.isArray(value) ? value : [value]).map((message) => `${field === "detail" ? "" : `${field}: `}${message}`),
  );
}
