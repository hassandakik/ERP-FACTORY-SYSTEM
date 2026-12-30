import { statusPillClass } from "@/lib/statusColors";
import { factoryPayrollText } from "@/i18n/catalog/factory-payroll";
/**
 * Pure helpers and lookup tables for the FactoryPayrollTab page.
 *
 * Extracted from FactoryPayrollTab.tsx during the Phase 4 god-file split.
 */

export const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  DRAFT: {
    get label() {
      return factoryPayrollText("factory-payroll.draft");
    },
    className: statusPillClass("warning"),
  },
  APPROVED: {
    get label() {
      return factoryPayrollText("factory-payroll.approved");
    },
    className: statusPillClass("info"),
  },
  PAID: {
    get label() {
      return factoryPayrollText("factory-payroll.paid2");
    },
    className: statusPillClass("success"),
  },
};

export function projectionDates(projectionPeriod: "daily" | "weekly" | "biweekly" | "monthly") {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmtD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (projectionPeriod === "daily") {
    const t = fmtD(now);
    return { start: t, end: t };
  }
  if (projectionPeriod === "weekly") {
    const s = new Date(now);
    s.setDate(now.getDate() - 6);
    return { start: fmtD(s), end: fmtD(now) };
  }
  if (projectionPeriod === "biweekly") {
    const s = new Date(now);
    s.setDate(now.getDate() - 13);
    return { start: fmtD(s), end: fmtD(now) };
  }
  // monthly — first to last of current month
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: fmtD(first), end: fmtD(last) };
}
