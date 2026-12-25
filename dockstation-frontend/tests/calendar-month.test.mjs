import test from "node:test";
import assert from "node:assert/strict";
import { monthBounds, monthGrid, shiftMonth, monthTitle } from "../lib/calendar-month.ts";

test("December calendar aligns Monday through Sunday across the year boundary", () => {
  const cells = monthGrid("2026-12-25");
  assert.equal(cells[0].date, "2026-11-30");
  assert.equal(cells.at(-1).date, "2027-01-03");
  assert.equal(cells.filter((cell) => cell.inMonth).length, 31);
  assert.equal(cells.length % 7, 0);
  assert.deepEqual(monthBounds("2026-12-25"), { start: "2026-12-01", end: "2026-12-31" });
});

test("leap years, six-row months and short-month navigation", () => {
  assert.equal(monthBounds("2028-02-15").end, "2028-02-29");
  assert.equal(monthBounds("2027-02-15").end, "2027-02-28");
  assert.equal(monthGrid("2026-08-15").length, 42);
  assert.equal(shiftMonth("2026-01-31", 1), "2026-02-28");
  assert.equal(shiftMonth("2026-12-25", 1), "2027-01-25");
  assert.equal(shiftMonth("2027-01-25", -1), "2026-12-25");
  assert.equal(monthTitle("2026-12-25"), "December 2026");
});
