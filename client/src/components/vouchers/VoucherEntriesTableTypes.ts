// Extracted from ./VoucherEntriesTable.tsx to keep that module under the source-size cap.
import { UseFieldArrayReturn, UseFormReturn } from "react-hook-form";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import type { VoucherMoney } from "@/pages/vouchers/voucherMoney";
import type { Account } from "@/components/AccountSidebar";
import { vouchersText } from "@/i18n/catalog/vouchers";

export const ENTRY_TYPE_BADGE: Record<string, { label: string; cls: string }> = {
  bank: {
    get label() {
      return vouchersText("vouchers.bank");
    },
    cls: "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
  },
  ledger: {
    get label() {
      return vouchersText("vouchers.ledger");
    },
    cls: "bg-muted text-muted-foreground",
  },
  supplier: {
    get label() {
      return vouchersText("vouchers.supplier");
    },
    cls: "bg-warning-soft text-warning-soft-foreground",
  },
  employee: {
    get label() {
      return vouchersText("vouchers.staff");
    },
    cls: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
  },
  fixedAsset: {
    get label() {
      return vouchersText("vouchers.asset");
    },
    cls: "bg-warning-soft text-warning-soft-foreground",
  },
  customer: {
    get label() {
      return vouchersText("vouchers.customer");
    },
    cls: "bg-success-soft text-success-soft-foreground",
  },
  factorySupplier: { label: "F.Supp", cls: "bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300" },
};

/**
 * One row of the entries table, derived from the voucher form's own Zod schema
 * so the table and the form cannot drift apart.
 */
export type VoucherEntry = VoucherFormData["entries"][number];

export interface VoucherEntriesTableProps {
  form: UseFormReturn<VoucherFormData>;
  fieldArray: UseFieldArrayReturn<VoucherFormData, "entries", "id">;
  entries: VoucherEntry[];
  total: number;
  /** The currency the lines' amounts are typed in; they are shown and sent as typed. */
  money: VoucherMoney;
  mode: "payment" | "receipt";
  onAmountCommit?: (rowIndex: number) => void;
  activeRow: number | null;
  filteredSidebarAccounts: Account[];
  sidebarHighlightedIndex: number;
  setSidebarHighlightedIndex: (index: number) => void;
  setSidebarSearchValue: (value: string) => void;
  handleSidebarAccountSelect: (account: Account) => void;
  sidebarAccounts?: Account[];
  onRowFocus: (rowIndex: number, fieldName: string) => void;
  onRowBlur: () => void;
  isFactoryCompany?: boolean;
  onAutoCreateAccount?: (name: string) => Promise<Account | null>;
  isAutoCreating?: boolean;
}
