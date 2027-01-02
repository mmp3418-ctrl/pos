"use client";

import { useState } from "react";

import { barcodeModules, normalizeBarcode } from "@/lib/products/barcode";

export function BarcodePreview({ value }: { value: string }) {
  const code = normalizeBarcode(value);
  const modules = barcodeModules(code);
  const [copied, setCopied] = useState(false);

  if (!code) {
    return null;
  }

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const input = document.createElement("textarea");
        input.value = code;
        input.setAttribute("readonly", "true");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_600);
    } catch (error) {
      console.warn("barcode copy failed", error);
    }
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--workspace)] p-3">
      <div className="overflow-x-auto rounded-xl bg-white px-3 py-2">
        <svg
          role="img"
          aria-label={`معاينة الباركود ${code}`}
          viewBox={`0 0 ${Math.max(modules.length, 1)} 48`}
          preserveAspectRatio="none"
          className="mx-auto h-14 w-full max-w-sm"
        >
          {modules.map((bit, index) =>
            bit ? <rect key={index} x={index} y={0} width={1} height={36} fill="#141517" /> : null,
          )}
        </svg>
        <p className="mt-1 text-center font-mono text-sm tracking-[0.18em] text-[var(--ink)]" dir="ltr">
          {code}
        </p>
      </div>
      <button type="button" className="btn-pos w-fit min-h-10 px-3 text-sm" onClick={() => void copy()}>
        {copied ? "تم النسخ" : "نسخ الباركود"}
      </button>
    </div>
  );
}
