import { formatCurrency } from "@/lib/format";

const SLICE_COLORS = ["#1c1f26", "#4b5260", "#7b8290", "#b4b9c2", "#d7dbe1"];

type CategoryDonutProps = {
  slices: Array<{ name: string; total_minor: number }>;
  currency: string;
  locale: string;
};

export function CategoryDonut({ slices, currency, locale }: CategoryDonutProps) {
  const total = slices.reduce((sum, slice) => sum + slice.total_minor, 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 140 140" className="mx-auto size-36" role="img" aria-label="المبيعات حسب التصنيف">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#eceef1" strokeWidth="16" />
        {total > 0
          ? slices.map((slice, index) => {
              const length = (slice.total_minor / total) * circumference;
              const circle = (
                <circle
                  key={slice.name}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={SLICE_COLORS[index % SLICE_COLORS.length]}
                  strokeWidth="16"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 70 70)"
                />
              );
              offset += length;
              return circle;
            })
          : null}
        <text x="70" y="74" textAnchor="middle" className="fill-foreground text-sm font-semibold">
          {formatCurrency(total, currency, locale)}
        </text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {slices.length === 0 ? (
          <li className="text-muted">لا توجد مبيعات مصنّفة بعد.</li>
        ) : (
          slices.map((slice) => {
            const percent = total > 0 ? Math.round((slice.total_minor / total) * 100) : 0;
            return (
              <li key={slice.name} className="flex items-center justify-between gap-3">
                <span className="truncate">{slice.name}</span>
                <span className="tabular-nums text-muted">{percent}%</span>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
