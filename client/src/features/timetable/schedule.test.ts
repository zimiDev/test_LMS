import { describe, expect, it } from "vitest";
import { isoOf, isoWeekdayOf, openWeekdays, shownWeekDates } from "./schedule";

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };
const B = (id: string, days: number[], active = true) => ({ id, active, workingHours: { days } });

describe("timetable days follow the branch working days", () => {
  it("uses one branch's days, or the union of active branches", () => {
    const list = [B("a", [1, 2, 3, 4, 5, 6]), B("b", [1, 2, 3, 4, 5, 6, 7]), B("c", [7], false)];
    expect(openWeekdays(list, "a")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(openWeekdays(list, "b")).toContain(7);
    expect(openWeekdays(list)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(openWeekdays([B("a", [1, 2, 3, 4, 5, 6]), B("c", [7], false)])).not.toContain(7);
    expect(openWeekdays([])).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("hides a closed Sunday, but keeps a Sunday that already has lessons", () => {
    const monday = "2026-11-30";
    expect(isoWeekdayOf(monday)).toBe(1);
    expect(isoWeekdayOf("2026-12-06")).toBe(7);
    expect(shownWeekDates(monday, [1, 2, 3, 4, 5, 6], [], addDays)).toHaveLength(6);
    expect(shownWeekDates(monday, [1, 2, 3, 4, 5, 6], ["2026-12-06"], addDays)).toContain("2026-12-06");
    expect(shownWeekDates(monday, [1, 2, 3, 4, 5, 6, 7], [], addDays)).toHaveLength(7);
    expect(shownWeekDates(monday, [1, 3, 5], ["2026-12-01"], addDays)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-04"]);
  });
});
