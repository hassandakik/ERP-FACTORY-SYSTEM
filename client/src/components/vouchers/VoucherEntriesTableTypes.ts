// Extracted from ./VoucherEntriesTable.tsx to keep that module under the source-size cap.
import { tonePillClass } from "@/lib/statusColors";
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
    cls: tonePillClass("blue"),
  },
  ledger: {
    get label() {
      return vouchersText("vouchers.ledger");
    },
    cls: tonePillClass("neutral"),
  },
  supplier: {
    get label() {
      return vouchersText("vouchers.supplier");
    },
    cls: tonePillClass("amber"),
  },
  employee: {
    get label() {
      return vouchersText("vouchers.staff");
    },
    cls: tonePillClass("purple"),
  },
  fixedAsset: {
    get label() {
      return vouchersText("vouchers.asset");
    },
    cls: tonePillClass("orange"),
  },
  customer: {
    get label() {
      return vouchersText("vouchers.customer");
    },
    cls: tonePillClass("emerald"),
  },
  factorySupplier: { label: "F.Supp", cls: tonePillClass("teal") },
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
