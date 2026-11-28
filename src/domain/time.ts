// Fechas en la zona horaria de la cuenta. Las ventanas de día y mes son locales, no UTC:
// un pago a las 23:59 del 8 en Bogotá es del día 8 aunque en UTC ya sea el 9.

export type LocalDate = { year: number; month: number; day: number };

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

function wallClock(instant: Date, timeZone: string) {
  const parts = formatter(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** Fecha calendario de `instant` en `timeZone`. */
export function localDate(instant: Date, timeZone: string): LocalDate {
  const { year, month, day } = wallClock(instant, timeZone);
  return { year, month, day };
}

/** Número de día civil (días desde 1970-01-01); sirve para restar fechas sin zonas horarias. */
export function civilDay(d: LocalDate): number {
  return Math.floor(Date.UTC(d.year, d.month - 1, d.day) / DAY_MS);
}

function fromCivilDay(n: number): LocalDate {
  const dt = new Date(n * DAY_MS);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

function offsetMs(instantMs: number, timeZone: string): number {
  const w = wallClock(new Date(instantMs), timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/** Instante UTC de la medianoche local de `d` en `timeZone`. */
export function zonedMidnight(d: LocalDate, timeZone: string): Date {
  const guess = Date.UTC(d.year, d.month - 1, d.day);
  let ts = guess - offsetMs(guess, timeZone);
  ts = guess - offsetMs(ts, timeZone); // segunda pasada por si hay cambio de horario
  return new Date(ts);
}

/** [start, end) del día local que contiene `now`, en UTC. Para sumar las salidas de hoy. */
export function localDayRange(now: Date, timeZone: string): { start: Date; end: Date } {
  const today = localDate(now, timeZone);
  return {
    start: zonedMidnight(today, timeZone),
    end: zonedMidnight(fromCivilDay(civilDay(today) + 1), timeZone),
  };
}

/** [start, end) del mes local que contiene `now`, en UTC. Para sumar las salidas del mes. */
export function localMonthRange(now: Date, timeZone: string): { start: Date; end: Date } {
  const today = localDate(now, timeZone);
  const next = addMonths(today.year, today.month, 1);
  return {
    start: zonedMidnight({ year: today.year, month: today.month, day: 1 }, timeZone),
    end: zonedMidnight({ year: next.year, month: next.month, day: 1 }, timeZone),
  };
}

/**
 * ¿`now` cae dentro de ±windowDays del día `dayOfMonth` (en el mes anterior, el actual o el siguiente)?
 * Un día 31 en un mes de 30 días se toma como el último día del mes.
 */
export function isWithinMonthlyWindow(
  now: Date,
  timeZone: string,
  dayOfMonth: number,
  windowDays: number,
): boolean {
  const today = localDate(now, timeZone);
  const t = civilDay(today);
  for (const delta of [-1, 0, 1]) {
    const { year, month } = addMonths(today.year, today.month, delta);
    const day = Math.min(dayOfMonth, daysInMonth(year, month));
    if (Math.abs(t - civilDay({ year, month, day })) <= windowDays) return true;
  }
  return false;
}
