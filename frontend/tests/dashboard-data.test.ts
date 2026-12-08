import { describe, expect, it } from "vitest";
import {
  getPeriodData,
  getSourceRows,
  getSyntheticHistory,
  sumPeriod,
} from "@/lib/dashboard-data";

describe("synthetic business data", () => {
  it("creates a clearly bounded 20-year monthly history", () => {
    const history = getSyntheticHistory("marketing");

    expect(history).toHaveLength(240);
    expect(history[0].month).toBe("2006-01");
    expect(history.at(-1)?.month).toBe("2025-12");
  });

  it("reconciles clinic funnel totals at each stage", () => {
    const history = getSyntheticHistory("clinic");

    for (const month of history) {
      expect(month.consultationsBooked).toBeLessThanOrEqual(month.leads);
      expect(month.consultationsCompleted).toBeLessThanOrEqual(
        month.consultationsBooked,
      );
      expect(month.surgeriesBooked).toBeLessThanOrEqual(
        month.consultationsCompleted,
      );
      expect(month.surgeriesCompleted).toBeLessThanOrEqual(
        month.surgeriesBooked,
      );
      expect(month.revenue).toBeGreaterThanOrEqual(0);
    }
  });

  it("makes period filters and source allocations agree with selected totals", () => {
    const history = getSyntheticHistory("marketing");
    const { current, previous } = getPeriodData(history, "12m");
    const totals = sumPeriod(current);
    const rows = getSourceRows("marketing", totals);

    expect(current).toHaveLength(12);
    expect(previous).toHaveLength(12);
    expect(rows.reduce((sum, row) => sum + row.leads, 0)).toBe(totals.leads);
    expect(rows.reduce((sum, row) => sum + row.conversions, 0)).toBe(
      totals.acquiredCustomers,
    );
    expect(rows.reduce((sum, row) => sum + row.revenue, 0)).toBe(
      totals.revenue,
    );
    expect(rows.reduce((sum, row) => sum + row.spend, 0)).toBe(
      totals.marketingSpend,
    );
    expect(getPeriodData(history, "20y").current).toHaveLength(240);
  });
});
