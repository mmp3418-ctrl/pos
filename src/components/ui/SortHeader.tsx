"use client";

type SortHeaderProps = {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  align?: "start" | "end";
  onClick: () => void;
};

export function SortHeader({
  label,
  active,
  direction,
  align = "start",
  onClick,
}: SortHeaderProps) {
  return (
    <th
      className={`px-3 py-3 font-medium ${align === "end" ? "text-end" : "text-start"}`}
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={onClick}
        className="inline-flex min-h-11 items-center gap-1 font-medium text-foreground"
      >
        {label}
        <span aria-hidden="true" className="tabular-nums text-muted">
          {active ? (direction === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );
}
