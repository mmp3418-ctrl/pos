import { formatCurrency } from "@/lib/format";

type RevenueChartProps = {
  series: Array<{ label: string; total_minor: number }>;
  currency: string;
  locale: string;
};

export function RevenueChart({ series, currency, locale }: RevenueChartProps) {
  const width = 640;
  const height = 220;
  const padX = 8;
  const padY = 16;
  const plotWidth = width - padX * 2;
  const plotHeight = height - padY * 2;
  const max = Math.max(...series.map((point) => point.total_minor), 0);
  const scaleMax = max > 0 ? max : 1;
  const coords = series.map((point, index) => {
    const x =
      series.length <= 1
        ? width / 2
        : padX + (index / (series.length - 1)) * plotWidth;
    const y = padY + plotHeight - (point.total_minor / scaleMax) * plotHeight;
    return { ...point, x, y };
  });
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;
  const ticks = [0, 0.5, 1];

  return (
    <div className="space-y-4">
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full" role="img" aria-label="نظرة الإيراد">
          {ticks.map((tick) => {
            const y = padY + plotHeight - tick * plotHeight;
            return (
              <line
                key={tick}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#e2e5ea"
                strokeWidth="1"
              />
            );
          })}
          <polygon points={area} fill="#eceef1" />
          <polyline fill="none" stroke="#1c1f26" strokeWidth="2.5" points={line} />
        </svg>
      </div>
      <div className="flex justify-between gap-2 text-sm text-muted">
        <span>{series[0]?.label ?? "—"}</span>
        <span className="tabular-nums text-foreground">
          {formatCurrency(series.at(-1)?.total_minor ?? 0, currency, locale)}
        </span>
        <span>{series.at(-1)?.label ?? "—"}</span>
      </div>
      {max > 0 ? (
        <p className="sr-only">أعلى قيمة {formatCurrency(max, currency, locale)}</p>
      ) : null}
    </div>
  );
}
