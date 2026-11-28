import { describe, expect, it } from "vitest";
import { localDate, localDayRange, localMonthRange } from "./time";

const TZ = "America/Bogota"; // UTC−5, sin horario de verano

describe("fechas locales", () => {
  it("04:59 UTC del 5 es el 4 en Bogotá", () => {
    expect(localDate(new Date("2026-12-05T04:59:00Z"), TZ)).toEqual({ year: 2026, month: 12, day: 4 });
  });

  it("el día local va de medianoche a medianoche en Bogotá", () => {
    const { start, end } = localDayRange(new Date("2026-12-05T04:59:00Z"), TZ);
    expect(start.toISOString()).toBe("2026-12-04T05:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-05T05:00:00.000Z");
  });

  it("el mes local de diciembre termina en la medianoche del 1 de enero en Bogotá", () => {
    const { start, end } = localMonthRange(new Date("2026-12-31T23:00:00-05:00"), TZ);
    expect(start.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });

  it("funciona en zonas con horario de verano", () => {
    // Santiago pasa a UTC−3 en septiembre; el 1 de diciembre empieza a las 03:00 UTC.
    const { start } = localMonthRange(new Date("2026-12-15T12:00:00Z"), "America/Santiago");
    expect(start.toISOString()).toBe("2026-12-01T03:00:00.000Z");
  });
});
