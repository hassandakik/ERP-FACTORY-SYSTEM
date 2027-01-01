// Extracted from ./LedgerVoucherEntries.tsx: the stock lines of a voucher.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";
import { erpInterfaceLabelsCatalog } from "@/i18n/catalog/erp-interface-labels";
import type { ViewVoucherEntry } from "../types";
import type { LedgerVoucherEntriesProps } from "./AccountEntriesTable";
import { formatCount } from "@/lib/format";

const quantityOf = (entry: ViewVoucherEntry) => parseFloat(entry.quantity || "0");
const rateOf = (entry: ViewVoucherEntry) => (entry.rate != null ? parseFloat(entry.rate) : 0);

function totalOf(entry: ViewVoucherEntry) {
  return entry.totalAmount != null ? parseFloat(entry.totalAmount) : quantityOf(entry) * rateOf(entry);
}

/** What the entry adds to the voucher total: the size of its value, whichever way the goods went. */
function valueOf(entry: ViewVoucherEntry) {
  if (entry.totalAmount != null) return Math.abs(parseFloat(entry.totalAmount));
  return Math.abs(quantityOf(entry)) * rateOf(entry);
}

function quantityTotal(entries: ViewVoucherEntry[]) {
  return entries
    .reduce((sum, entry) => sum + Math.abs(quantityOf(entry)), 0)
    .toFixed(3)
    .replace(/\.?0+$/, "");
}

type StockEntriesTableProps = Pick<
  LedgerVoucherEntriesProps,
  | "selectedVoucher"
  | "viewVoucherEntries"
  | "isPOSUser"
  | "isStockTransferType"
  | "transferDetail"
  | "formatAmount"
  | "user"
>;

const extraCostOf = (entry: ViewVoucherEntry) => (entry as { extraCost?: string }).extraCost;

/** A transfer line says how much of its value is transfer cost. */
function EntryTotal({
  entry,
  isStockTransferType,
  formatAmount,
}: { entry: ViewVoucherEntry } & Pick<LedgerVoucherEntriesProps, "isStockTransferType" | "formatAmount">) {
  const { tNode } = useModuleTranslation(daybookCatalog);
  return (
    <>
      {formatAmount(totalOf(entry))}
      {isStockTransferType && extraCostOf(entry) && (
        <div className="text-xs text-muted-foreground">
          {tNode("daybook.incl", { extraCost: formatAmount(Number(extraCostOf(entry))) })}
        </div>
      )}
    </>
  );
}

/** Production and consumption are told apart in a mixed voucher, which has its own total line underneath. */
export function StockEntriesTable({
  selectedVoucher,
  viewVoucherEntries,
  isPOSUser,
  isStockTransferType,
  transferDetail,
  formatAmount,
  user,
}: StockEntriesTableProps) {
  const { t } = useModuleTranslation(daybookCatalog);
  const { t: label } = useModuleTranslation(erpInterfaceLabelsCatalog);
  const isMixed = selectedVoucher.voucherType === "Mixed";
  const showAmounts = !isPOSUser && user && !hasRolePermission(user.role, "pos.terminal");
  const footerOf = (value: string) => (isMixed ? undefined : value);
  return (
    <DataTable
      rows={viewVoucherEntries}
      rowKey={(entry) => entry.id}
      emptyMessage={t("daybook.noItemsFoundFor")}
      footerWhenEmpty
      columns={[
        {
          id: "item",
          header: label("erp-interface-labels.itemName"),
          className: "font-medium",
          cell: (entry) => entry.stockItemName || entry.accountName,
          footer: footerOf(label("erp-interface-labels.total")),
        },
        isMixed && {
          id: "type",
          header: label("erp-interface-labels.type"),
          cell: (entry) => <AdjustmentTypeBadge entry={entry} />,
        },
        isStockTransferType && {
          id: "source",
          header: t("daybook.sourceLocation"),
          className: "text-sm text-muted-foreground",
          cell: (entry) => entry.sourceLocationName || transferDetail?.sourceLocationName || "—",
        },
        {
          id: "quantity",
          header: label("erp-interface-labels.qty"),
          numeric: true,
          className: "font-mono",
          cell: (entry) => formatCount(Math.abs(quantityOf(entry))),
          footer: footerOf(quantityTotal(viewVoucherEntries)),
          footerClassName: "font-mono font-bold",
        },
        showAmounts && {
          id: "amount",
          header: label("erp-interface-labels.amount"),
          numeric: true,
          className: "font-mono",
          cell: (entry) => formatAmount(rateOf(entry)),
        },
        showAmounts && {
          id: "total",
          header: t("daybook.totalAmount"),
          numeric: true,
          className: "font-mono",
          cell: (entry) => <EntryTotal {...{ entry, isStockTransferType, formatAmount }} />,
          footer: footerOf(formatAmount(viewVoucherEntries.reduce((sum, entry) => sum + valueOf(entry), 0))),
          footerClassName: "font-mono font-bold",
        },
      ]}
    />
  );
}

function AdjustmentTypeBadge({ entry }: { entry: ViewVoucherEntry }) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <Badge variant={entry.adjustmentType === "Production" ? "default" : "secondary"}>
      {entry.adjustmentType || (quantityOf(entry) > 0 ? t("daybook.production") : t("daybook.consumption"))}
    </Badge>
  );
}
