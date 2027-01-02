"use client";

import type { InputHTMLAttributes } from "react";

import { parseNumericToMinor, trimDecimalDisplay } from "@/lib/pos/money";

type DecimalInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
  onCommit?: (value: string, minor: number | null) => void;
  scale?: number;
  step?: string;
};

export function DecimalInput({
  value,
  onChange,
  onCommit,
  scale = 3,
  step = "any",
  className,
  onBlur,
  onKeyDown,
  ...rest
}: DecimalInputProps) {
  function commit() {
    const parsed = parseNumericToMinor(value, scale);
    if (!parsed.ok) {
      onCommit?.(value, parsed.empty ? 0 : null);
      return;
    }
    const display = trimDecimalDisplay(parsed.display);
    onChange(display);
    onCommit?.(display, parsed.minor);
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      step={step}
      dir="ltr"
      value={value}
      className={className}
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => {
        commit();
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
        onKeyDown?.(event);
      }}
    />
  );
}
