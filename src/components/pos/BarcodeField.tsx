"use client";

import { FormEvent, useRef } from "react";

import { normalizeBarcodeInput } from "@/lib/utils";

type BarcodeFieldProps = {
  value: string;
  disabled?: boolean;
  feedback: string | null;
  onChange: (value: string) => void;
  onScan: (normalized: string) => void;
};

export function BarcodeField({
  value,
  disabled,
  feedback,
  onChange,
  onScan,
}: BarcodeFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeBarcodeInput(value);
    if (!normalized) {
      return;
    }

    onScan(normalized);
    onChange("");
    inputRef.current?.focus();
  }

  return (
    <form className="space-y-2" onSubmit={handleSubmit}>
      <label htmlFor="pos-barcode" className="block text-sm font-medium text-foreground">
        مسح الباركود
      </label>
      <input
        id="pos-barcode"
        ref={inputRef}
        value={value}
        disabled={disabled}
        autoFocus
        dir="ltr"
        autoComplete="off"
        placeholder="امسح الباركود ثم اضغط إدخال"
        onChange={(event) => onChange(event.target.value)}
        className="app-field min-h-12 placeholder:text-muted disabled:opacity-60"
      />
      {feedback ? (
        <p role="status" className="text-sm text-foreground font-medium">
          {feedback}
        </p>
      ) : null}
    </form>
  );
}
