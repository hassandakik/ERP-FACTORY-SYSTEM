import { describe, expect, it } from "vitest";
import { computeWorkerPayAmounts, type WorkerPayInput } from "../server/routes/payroll/core/workerPayAmounts";
import { toMoney } from "../server/lib/money";

const input: WorkerPayInput = {
  worker: { baseSalary: "30", hourlyRate: "4.50", overtimeRate: "6.75", payFrequency: "Daily" },
  days: 3,
  periodStart: "2026-12-01",
  periodEnd: "2026-12-03",
  attendance: [{ status: "Present" }, { status: "Half Day" }, { status: "Rest" }],
  bonus: toMoney(0),
  transportOverride: toMoney(0),
  advanceBalance: toMoney(0),
  advanceOverride: null,
  pendingDeductions: toMoney(0),
};

describe("approved machine payroll calculations", () => {
  it("preserves the existing daily formula when machine mode is off", () => {
    const result = computeWorkerPayAmounts(input);
    expect(result.base.toFixed(2)).toBe("90.00");
    expect(result.net.toFixed(2)).toBe("90.00");
    expect(result.overtimePay).toBeUndefined();
  });

  it("pays approved daily units plus separately calculated overtime", () => {
    const result = computeWorkerPayAmounts({
      ...input,
      machineHours: { hourly: false, regularMinutes: 720, overtimeMinutes: 90, dailyUnits: 1.5 },
    });
    expect(result.base.toFixed(2)).toBe("45.00");
    expect(result.overtimePay?.toFixed(2)).toBe("10.13");
    expect(result.overtimeHours?.toFixed(2)).toBe("1.50");
    expect(result.net.toFixed(2)).toBe("55.13");
  });

  it("uses approved regular minutes at the configured hourly rate", () => {
    const result = computeWorkerPayAmounts({
      ...input,
      worker: { ...input.worker, payFrequency: "Hourly" },
      machineHours: { hourly: true, regularMinutes: 450, overtimeMinutes: 30, dailyUnits: 1 },
      bonus: toMoney(3),
      advanceBalance: toMoney(5),
      pendingDeductions: toMoney(2),
    });
    expect(result.base.toFixed(2)).toBe("33.75");
    expect(result.overtimePay?.toFixed(2)).toBe("3.38");
    expect(result.net.toFixed(2)).toBe("33.13");
  });

  it("does not pay a rest day or absent day as a full daily wage", () => {
    const result = computeWorkerPayAmounts({
      ...input,
      attendance: [{ status: "Absent" }, { status: "Holiday" }, { status: "Rest" }],
      machineHours: { hourly: false, regularMinutes: 0, overtimeMinutes: 0, dailyUnits: 0 },
      transportOverride: toMoney(30),
    });
    expect(result.base.toFixed(2)).toBe("0.00");
    expect(result.transport.toFixed(2)).toBe("0.00");
    expect(result.net.toFixed(2)).toBe("0.00");
  });
});
