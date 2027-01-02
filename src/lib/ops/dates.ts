import type { DatePreset } from "./types";

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function toDateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function rangeForPreset(preset: DatePreset, now = new Date(), customFrom?: string, customTo?: string): { from: Date; to: Date } {
  if (preset === "custom") {
    const from = customFrom ? startOfLocalDay(new Date(`${customFrom}T00:00:00`)) : startOfLocalDay(now);
    const to = customTo ? endOfLocalDay(new Date(`${customTo}T00:00:00`)) : endOfLocalDay(now);
    return from.getTime() <= to.getTime() ? { from, to } : { from: to, to: from };
  }
  const to = endOfLocalDay(now);
  if (preset === "today") {
    return { from: startOfLocalDay(now), to };
  }
  if (preset === "7d") {
    const from = startOfLocalDay(now);
    from.setDate(from.getDate() - 6);
    return { from, to };
  }
  return { from: new Date(now.getFullYear(), now.getMonth(), 1), to };
}

export function inRange(iso: string, from: Date, to: Date): boolean {
  const time = Date.parse(iso);
  return Number.isFinite(time) && time >= from.getTime() && time <= to.getTime();
}

export function occurredOnInRange(occurredOn: string, from: Date, to: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) {
    return inRange(occurredOn, from, to);
  }
  const day = startOfLocalDay(new Date(`${occurredOn}T00:00:00`)).getTime();
  return day >= startOfLocalDay(from).getTime() && day <= startOfLocalDay(to).getTime();
}
