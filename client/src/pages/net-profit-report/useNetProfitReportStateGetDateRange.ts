import { netProfitReportText } from "@/i18n/catalog/net-profit-report";
// Extracted from ./useNetProfitReportState.tsx
import { toIsoLocalDate } from "@/lib/format/dates";

export type Period =
  "today" | "yesterday" | "this_week" | "this_month" | "this_year" | "all_time" | "specific_month" | "custom_range";

export const PERIODS: { value: Period; label: string }[] = [
  {
    value: "today",
    get label() {
      return netProfitReportText("net-profit-report.today");
    },
  },
  {
    value: "yesterday",
    get label() {
      return netProfitReportText("net-profit-report.yesterday");
    },
  },
  {
    value: "this_week",
    get label() {
      return netProfitReportText("net-profit-report.thisWeek");
    },
  },
  {
    value: "this_month",
    get label() {
      return netProfitReportText("net-profit-report.thisMonth");
    },
  },
  {
    value: "this_year",
    get label() {
      return netProfitReportText("net-profit-report.thisYear");
    },
  },
  {
    value: "all_time",
    get label() {
      return netProfitReportText("net-profit-report.allTime");
    },
  },
  {
    value: "specific_month",
    get label() {
      return netProfitReportText("net-profit-report.monthly");
    },
  },
  {
    value: "custom_range",
    get label() {
      return netProfitReportText("net-profit-report.customRange");
    },
  },
];

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function getDateRange(
  period: Period,
  specificMonth?: number,
  specificYear?: number,
  customFromDate?: string,
  customToDate?: string
): { startDate: string | null; endDate: string | null } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = toIsoLocalDate(now);

  if (period === "today") return { startDate: today, endDate: today };

  if (period === "yesterday") {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const y = toIsoLocalDate(yesterday);
    return { startDate: y, endDate: y };
  }

  if (period === "this_week") {
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(now);
    monday.setDate(diff);
    return { startDate: toIsoLocalDate(monday), endDate: today };
  }

  if (period === "this_month") {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { startDate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, endDate: toIsoLocalDate(lastDay) };
  }

  if (period === "this_year") {
    return { startDate: `${now.getFullYear()}-01-01`, endDate: today };
  }

  if (period === "specific_month" && specificMonth !== undefined && specificYear !== undefined) {
    const lastDay = new Date(specificYear, specificMonth, 0).getDate();
    const start = `${specificYear}-${pad(specificMonth)}-01`;
    const end = `${specificYear}-${pad(specificMonth)}-${pad(lastDay)}`;
    return { startDate: start, endDate: end };
  }

  if (period === "custom_range") {
    return {
      startDate: customFromDate || null,
      endDate: customToDate || null,
    };
  }

  return { startDate: null, endDate: null };
}
