"use client";

import {
  CART_HEIGHT_MAX,
  CART_HEIGHT_MIN,
  CART_HEIGHT_PRESETS,
  CART_WIDTH_MAX,
  CART_WIDTH_MIN,
  CART_WIDTH_PRESETS,
  type CartSize,
} from "@/lib/pos/cart-layout";

type CartSizeControlsProps = {
  size: CartSize;
  onChange: (size: CartSize) => void;
};

export function CartSizeControls({ size, onChange }: CartSizeControlsProps) {
  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-zinc-200/80 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-zinc-800">عرض السلة</span>
        <div className="flex flex-wrap gap-1">
          {CART_WIDTH_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={size.widthRem === preset.rem}
              onClick={() => onChange({ ...size, widthRem: preset.rem })}
              className="btn-ghost min-h-8 px-2 text-xs"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <label className="ms-auto flex min-w-32 flex-1 items-center gap-2">
          <span className="sr-only">شريط عرض السلة</span>
          <input
            type="range"
            min={CART_WIDTH_MIN}
            max={CART_WIDTH_MAX}
            step={1}
            value={size.widthRem}
            onChange={(event) => onChange({ ...size, widthRem: Number(event.target.value) })}
            className="w-full accent-zinc-800"
          />
          <span className="w-10 tabular-nums text-zinc-700">{size.widthRem}</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-zinc-800">ارتفاع السلة</span>
        <div className="flex flex-wrap gap-1">
          {CART_HEIGHT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={size.heightPct === preset.pct}
              onClick={() => onChange({ ...size, heightPct: preset.pct })}
              className="btn-ghost min-h-8 px-2 text-xs"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <label className="ms-auto flex min-w-32 flex-1 items-center gap-2">
          <span className="sr-only">شريط ارتفاع السلة</span>
          <input
            type="range"
            min={CART_HEIGHT_MIN}
            max={CART_HEIGHT_MAX}
            step={1}
            value={size.heightPct}
            onChange={(event) => onChange({ ...size, heightPct: Number(event.target.value) })}
            className="w-full accent-zinc-800"
          />
          <span className="w-10 tabular-nums text-zinc-700">{size.heightPct}%</span>
        </label>
      </div>
    </div>
  );
}
