import { useCallback, useEffect, useRef, useState } from "react";

export function Spinner({ label = "Loading…" }) {
  return (
    <div className="loading-row" role="status">
      <span className="spinner" />
      {label}
    </div>
  );
}

export function Toast({ message }) {
  if (!message) return null;
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState("");
  const timer = useRef(0);
  const show = useCallback((message) => {
    setToast(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 3400);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { toast, show };
}

/** Re-run `handler` whenever any page saves or deletes money data. */
export function useDataRefresh(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = () => ref.current?.();
    window.addEventListener("smartspend:refresh", listener);
    return () => window.removeEventListener("smartspend:refresh", listener);
  }, []);
}

export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="empty-state">
      {icon ? <span className="empty-icon">{icon}</span> : null}
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

export function TrendBadge({ value, goodWhenUp = true, label = "vs previous" }) {
  if (value === null || value === undefined || value === "") {
    return <span className="trend-badge is-flat">No previous period data</span>;
  }
  const n = Number(value);
  const tone = n === 0 ? "flat" : (n > 0) === goodWhenUp ? "good" : "bad";
  const arrow = n > 0 ? "▲" : n < 0 ? "▼" : "■";
  return (
    <span className={`trend-badge is-${tone}`} title={label}>
      {arrow} {Math.abs(n).toFixed(Math.abs(n) >= 10 ? 0 : 1)}% <small>{label}</small>
    </span>
  );
}

export function ProgressBar({ value, tone = "accent", height }) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`progressbar${height ? " is-thick" : ""}`} role="progressbar" aria-valuenow={Math.round(width)} aria-valuemin="0" aria-valuemax="100">
      <span className={`is-${tone}`} style={{ width: `${width}%` }} />
    </div>
  );
}

export function Field({ label, hint, error, children, className = "" }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error ? <small className="field-hint">{hint}</small> : null}
      {error ? <small className="field-error" role="alert">{error}</small> : null}
    </label>
  );
}
