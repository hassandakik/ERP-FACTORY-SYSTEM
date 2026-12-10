// Extracted from ./LedgerVouchers.tsx
import { format, startOfMonth, endOfMonth } from "date-fns";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";

interface VoucherEntry {
  id: number;
  voucherId: number;
  date: string;
  particulars: string;
  voucherType: string;
  voucherNumber: string;
  voucherDescription?: string | null;
  createdAt?: string | Date | null;
  companyId?: number;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface LedgerVouchersData {
  companyId: number;
  startDate: string;
  endDate: string;
  account: {
    id: number;
    code: string;
    name: string;
  };
  month: number;
  monthName: string;
  year: number;
  openingBalance: number;
  vouchers: VoucherEntry[];
  totals: {
    debit: number;
    credit: number;
  };
  closingBalance: number;
}

export function getInitialPeriodValue(year: number | null, month: number | null): PeriodFilterValue {
  if (year && month) {
    const monthDate = new Date(year, month - 1, 1);
    return {
      fromDate: format(startOfMonth(monthDate), "yyyy-MM-dd"),
      toDate: format(endOfMonth(monthDate), "yyyy-MM-dd"),
      preset: "custom",
    };
  }
  return getDefaultPeriodValue("today");
}
