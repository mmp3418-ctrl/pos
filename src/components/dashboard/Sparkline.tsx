type SparklineProps = {
  values: number[];
  dark?: boolean;
};

export function Sparkline({ values, dark = false }: SparklineProps) {
  const width = 120;
  const height = 36;
  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => {
      const x = values.length <= 1 ? 0 : (index / (values.length - 1)) * width;
      const y = height - (value / max) * (height - 4) - 2;
      return `${x},${y}`;
    })
    .join(" ");

  const hasMovement = values.some((value) => value > 0);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-9 w-28" aria-hidden="true">
      {hasMovement ? (
        <polyline
          fill="none"
          stroke={dark ? "#f4f5f7" : "#1c1f26"}
          strokeWidth="2"
          points={points || `0,${height} ${width},${height}`}
        />
      ) : (
        <line
          x1="0"
          x2={width}
          y1={height - 2}
          y2={height - 2}
          stroke={dark ? "#8b919c" : "#d7dbe1"}
          strokeWidth="2"
        />
      )}
    </svg>
  );
}
