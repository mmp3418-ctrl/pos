import { rangeForPreset, toDateInput } from "@/lib/ops/dates";
import type { DatePreset } from "@/lib/ops/types";

export const SHELL_RANGE_KEY = "manzuma.shell-range.v1";

export type ShellRangeState = {
  preset: DatePreset;
  customFrom: string;
  customTo: string;
};

export function defaultShellRange(): ShellRangeState {
  const today = toDateInput(new Date());
  return { preset: "today", customFrom: today, customTo: today };
}

export function readShellRange(): ShellRangeState {
  const fallback = defaultShellRange();
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = window.sessionStorage.getItem(SHELL_RANGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<ShellRangeState>;
    const preset = parsed.preset === "7d" || parsed.preset === "month" || parsed.preset === "custom" || parsed.preset === "today" ? parsed.preset : "today";
    return {
      preset,
      customFrom: typeof parsed.customFrom === "string" ? parsed.customFrom : fallback.customFrom,
      customTo: typeof parsed.customTo === "string" ? parsed.customTo : fallback.customTo,
    };
  } catch {
    return fallback;
  }
}

export function writeShellRange(state: ShellRangeState): void {
  if (typeof window === "undefined") {
    return;
  }
  window.sessionStorage.setItem(SHELL_RANGE_KEY, JSON.stringify(state));
}

export function shellRangeDates(state: ShellRangeState): { from: Date; to: Date } {
  return rangeForPreset(state.preset, new Date(), state.customFrom, state.customTo);
}
