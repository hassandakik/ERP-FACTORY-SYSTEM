import { toIsoLocalDate } from "@/lib/format/dates";
// Extracted from ./FactoryEmployeeWithdrawalsTab.tsx

export interface Employee {
  id: number;
  code: string | null;
  firstName: string;
  lastName: string;
  currentBalance: string;
}

export interface CashAccount {
  id: number;
  name: string;
  code: string;
}

export const today = () => toIsoLocalDate(new Date());
