export function toStoreCalendarDate(
  iso: string,
  timeZone: string,
): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || !timeZone.trim()) {
    return null;
  }

  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch (cause) {
    console.warn("formatting the store calendar date failed", cause);
    return null;
  }
}

export function isDateRangeInvalid(from: string, to: string): boolean {
  return Boolean(from && to && from > to);
}

export function lastStoreCalendarDays(
  count: number,
  timeZone: string,
  now = new Date(),
): string[] {
  const today = toStoreCalendarDate(now.toISOString(), timeZone);
  if (!today || count <= 0) {
    return [];
  }

  const [year, month, day] = today.split("-").map(Number);
  const days: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - 1, day - offset));
    days.push(date.toISOString().slice(0, 10));
  }

  return days;
}

export function calendarDaysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return 0;
  }

  return Math.max(0, Math.round((end - start) / 86_400_000));
}

export function matchesStoreDateRange(
  iso: string,
  from: string,
  to: string,
  timeZone: string,
): boolean {
  const day = toStoreCalendarDate(iso, timeZone);
  if (!day) {
    return false;
  }

  if (from && day < from) {
    return false;
  }

  if (to && day > to) {
    return false;
  }

  return true;
}
