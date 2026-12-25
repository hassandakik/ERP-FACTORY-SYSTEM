// Extracted from ./VoucherDetailsDialog.tsx
import { voucherNoteLabels } from "@/i18n/voucherKpiTranslations";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { SalesVoucherEntries } from "./voucherdetailsdialog/SalesVoucherEntries";
import { DaybookMessage } from "@/i18n/catalog/daybook";

const PROFIT_FILTERS = ["all", "gain", "loss", "even"] as const;

export function renderSalesVoucherEntries({
  viewVoucherEntries,
  viewProfitFilter,
  isPOSUser,
  cashAccountBalance,
  entryBalances,
  selectedDialogRow,
  setSelectedDialogRow,
  formatAmount,
}: {
  viewVoucherEntries: import("./types").ViewVoucherEntry[];
  viewProfitFilter: "all" | "gain" | "loss" | "even";
  isPOSUser: boolean;
  cashAccountBalance: string;
  entryBalances: Record<number, string>;
  selectedDialogRow: number | null;
  setSelectedDialogRow: VoucherDetailsDialogProps["setSelectedDialogRow"];
  formatAmount: VoucherDetailsDialogProps["formatAmount"];
}) {
  return (
    <SalesVoucherEntries
      viewVoucherEntries={viewVoucherEntries}
      viewProfitFilter={viewProfitFilter}
      isPOSUser={isPOSUser}
      cashAccountBalance={cashAccountBalance}
      entryBalances={entryBalances}
      selectedDialogRow={selectedDialogRow}
      setSelectedDialogRow={setSelectedDialogRow}
      formatAmount={formatAmount}
    />
  );
}

export function renderVoucherDetailsDialogDiv({
  showNoteItems,
  language,
  isRetailSale,
  viewEntriesLoading,
  isSalesLike,
  isPOSUser,
  viewProfitFilter,
  setViewProfitFilter,
}: {
  showNoteItems: boolean;
  language: "en" | "ar" | "fr";
  isRetailSale: boolean;
  viewEntriesLoading: boolean;
  isSalesLike: boolean;
  isPOSUser: boolean;
  viewProfitFilter: VoucherDetailsDialogProps["viewProfitFilter"];
  setViewProfitFilter: (v: "all" | "gain" | "loss" | "even") => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <h3 className="font-semibold text-lg flex items-center gap-2">
        {showNoteItems ? (
          voucherNoteLabels.accounting[language]
        ) : isRetailSale ? (
          <DaybookMessage k="daybook.accountingEntries" />
        ) : (
          <DaybookMessage k="daybook.entriesLabel" />
        )}
        {viewEntriesLoading && <Skeleton className="h-4 w-4 rounded-full" />}
      </h3>
      {isSalesLike && !isPOSUser && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">
            <DaybookMessage k="daybook.filterLabel" />
          </span>
          <div className="flex items-center gap-1 p-1 bg-muted/50 rounded-lg">
            {PROFIT_FILTERS.map((filter) => (
              <Button
                key={filter}
                variant={viewProfitFilter === filter ? "secondary" : "ghost"}
                size="sm"
                className="h-7 text-xs px-2.5 capitalize"
                onClick={() => setViewProfitFilter(filter)}
              >
                {filter}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
