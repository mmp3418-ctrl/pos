import type { ReactNode } from "react";

export function KpiCard({
  label,
  value,
  hint,
  highlight = false,
  trend,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  highlight?: boolean;
  trend?: { label: string; up: boolean } | null;
}) {
  return (
    <article className={highlight ? "kpi-card kpi-highlight p-4" : "kpi-card p-4"}>
      <p className={`text-sm font-medium ${highlight ? "text-[var(--shell-muted)]" : "text-[var(--muted)]"}`}>{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums leading-none">{value}</p>
      {hint ? <p className={`mt-2 text-xs leading-5 ${highlight ? "text-[var(--shell-muted)]" : "text-[var(--muted)]"}`}>{hint}</p> : null}
      {trend ? (
        <span className={`status-badge mt-3 ${trend.up ? "trend-up" : "trend-down"}`}>{trend.label}</span>
      ) : null}
    </article>
  );
}
