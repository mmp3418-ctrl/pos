"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { defaultShellRange, readShellRange, shellRangeDates, writeShellRange, type ShellRangeState } from "@/lib/shell/range";
import type { DatePreset } from "@/lib/ops/types";

type ShellContextValue = {
  query: string;
  setQuery: (value: string) => void;
  preset: DatePreset;
  customFrom: string;
  customTo: string;
  setPreset: (preset: DatePreset) => void;
  setCustomFrom: (value: string) => void;
  setCustomTo: (value: string) => void;
  range: { from: Date; to: Date };
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [rangeState, setRangeState] = useState<ShellRangeState>(() => (typeof window === "undefined" ? defaultShellRange() : readShellRange()));

  function commit(next: ShellRangeState) {
    setRangeState(next);
    writeShellRange(next);
  }

  const value = useMemo<ShellContextValue>(() => {
    const range = shellRangeDates(rangeState);
    return {
      query,
      setQuery,
      preset: rangeState.preset,
      customFrom: rangeState.customFrom,
      customTo: rangeState.customTo,
      setPreset: (preset) => commit({ ...rangeState, preset }),
      setCustomFrom: (customFrom) => commit({ ...rangeState, preset: "custom", customFrom }),
      setCustomTo: (customTo) => commit({ ...rangeState, preset: "custom", customTo }),
      range,
    };
  }, [query, rangeState]);

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) {
    throw new Error("useShell must be used within ShellProvider");
  }
  return value;
}
