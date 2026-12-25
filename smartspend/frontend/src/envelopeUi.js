export const ENVELOPE_COLORS = ["#F59E0B", "#38BDF8", "#F472B6", "#A78BFA", "#34D399", "#FB7185", "#22D3EE"];

export function formatAmount(amount) {
  const value = Number(amount || 0);
  if (value >= 100000) {
    return `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
  }
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: value % 1 ? 2 : 0 }).format(value)}`;
}

/** Short currency for tight calendar cells: ₹850, ₹12k, ₹1.5k, ₹2.5L. */
export function formatCompact(amount) {
  const value = Number(amount || 0);
  const trim = (n) => n.toFixed(n >= 100 || Number.isInteger(n) ? 0 : 1).replace(/\.0$/, "");
  if (value >= 10000000) return `₹${trim(value / 10000000)}Cr`;
  if (value >= 100000) return `₹${trim(value / 100000)}L`;
  if (value >= 1000) return `₹${trim(value / 1000)}k`;
  return formatAmount(value);
}

export function statusLabel(envelope) {
  if (envelope.status === "over") return "Over limit";
  if (envelope.status === "low") return "Getting close";
  if (envelope.status === "ok") return "On track";
  return "No limit";
}

export function statusTone(envelope) {
  if (envelope.status === "over") return "#FB7185";
  if (envelope.status === "low") return "#FBBF24";
  if (envelope.status === "ok") return "#34D399";
  return "#9CA3AF";
}

export function categoryColor(envelope, index) {
  if (/^#[0-9a-f]{6}$/i.test(envelope.color || "") && envelope.color.toLowerCase() !== "#d4af37") {
    return envelope.color;
  }
  return ENVELOPE_COLORS[index % ENVELOPE_COLORS.length];
}
