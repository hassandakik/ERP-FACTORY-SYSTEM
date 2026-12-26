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
    className: "bg-warning-soft text-warning-soft-foreground",
  },
  APPROVED: {
    get label() {
      return factoryPayrollText("factory-payroll.approved");
    },
    className: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  },
  PAID: {
    get label() {
      return factoryPayrollText("factory-payroll.paid2");
    },
    className: "bg-success-soft text-success-soft-foreground",
  },
};

export function fmtDate(d: string | null | undefined, fmt: (d: string | Date) => string) {
  if (!d) return "—";
  return fmt(d);
}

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
