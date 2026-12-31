/** The ledger lines of one period between its opening and current balance. */
import { PhoneFilterMenus } from "@/components/ui/phone-filter-row";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { LedgerVouchersData } from "./LedgerVouchersHelpers";
import { ledgerVoucherFields, type LedgerLine } from "./ledgerVoucherHeaders";
import type { useLedgerVouchersState } from "./useLedgerVouchersState";
import { voucherTypePillClass } from "@/lib/statusColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog } from "@/i18n/catalog/voucher-lists";

export function LedgerVouchersTable({
  data,
  formatAmount,
  formatShortDate,
  handleVoucherClick,
  isPhone,
  menus,
  visibleRows,
}: Pick<ReturnType<typeof useLedgerVouchersState>, "formatAmount" | "formatShortDate" | "handleVoucherClick"> & {
  data: LedgerVouchersData;
  isPhone: boolean;
  menus: Pick<
    ReturnType<typeof useLoadedTableColumnMenus<LedgerLine, (typeof ledgerVoucherFields)[number]>>,
    "active" | "clear" | "render"
  >;
  visibleRows: LedgerLine[];
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const formatBal = (bal: number) => (bal === 0 ? "—" : `${formatAmount(Math.abs(bal))} ${bal >= 0 ? "Cr" : "Dr"}`);
  return (
    <div className="border rounded-lg overflow-x-auto max-sm:border-0">
      {(isPhone || menus.active) && (
        <div className="flex flex-wrap items-center gap-2 px-2 py-1">
          {isPhone && (
            <PhoneFilterMenus>
              {ledgerVoucherFields.map((field) => (
                <span key={field}>{menus.render(field, "mobile")}</span>
              ))}
            </PhoneFilterMenus>
          )}
          {menus.active && (
            <Button type="button" size="sm" variant="ghost" onClick={menus.clear}>
              {t("voucher-lists.clearColumnFilters")}
            </Button>
          )}
        </div>
      )}
      <ErpListTable pageKey="ledger-vouchers" mobileLayout="cards" scrollLabel={t("voucher-lists.ledgerVouchers2")}>
        <TableHeader className="sticky top-0 z-30 bg-background">
          <LedgerColumnsRow isPhone={isPhone} menus={menus} />
        </TableHeader>
        <TableBody>
          {/* Opening Balance Row */}
          <TableRow className="bg-muted/20 font-semibold">
            <TableCell className="text-sm text-muted-foreground" colSpan={3}>
              {t("voucher-lists.openingBalance")}
            </TableCell>
            <TableCell className="text-end font-mono text-sm text-muted-foreground">—</TableCell>
            <TableCell className="text-end font-mono text-sm text-muted-foreground">—</TableCell>
            <TableCell className="text-end font-mono text-sm">{formatBal(data.openingBalance)}</TableCell>
          </TableRow>
          {visibleRows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-8">
                <p className="text-muted-foreground">
                  {menus.active ? t("voucher-lists.noVouchersMatchThe") : t("voucher-lists.noVouchersFoundFor")}
                </p>
              </TableCell>
            </TableRow>
          ) : (
            visibleRows.map((voucher) => (
              <LedgerVoucherRow
                key={voucher.id}
                voucher={voucher}
                formatAmount={formatAmount}
                formatBal={formatBal}
                formatShortDate={formatShortDate}
                handleVoucherClick={handleVoucherClick}
                isPhone={isPhone}
              />
            ))
          )}
        </TableBody>
        <LedgerVoucherTotals data={data} formatAmount={formatAmount} formatBal={formatBal} />
      </ErpListTable>
    </div>
  );
}

function LedgerColumnsRow({
  isPhone,
  menus,
}: {
  isPhone: boolean;
  menus: Parameters<typeof LedgerVouchersTable>[0]["menus"];
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <TableRow className="bg-muted/50">
      <TableHead className="w-28">{isPhone ? t("voucher-lists.date") : menus.render("date", "desktop")}</TableHead>
      <TableHead className="w-28">{isPhone ? t("voucher-lists.type") : menus.render("kind", "desktop")}</TableHead>
      <TableHead className="hidden sm:table-cell">
        {isPhone ? t("voucher-lists.particulars") : menus.render("particulars", "desktop")}
      </TableHead>
      <TableHead className="text-end w-32">{t("voucher-lists.debit")}</TableHead>
      <TableHead className="text-end w-32">{t("voucher-lists.credit")}</TableHead>
      <TableHead className="text-end w-36">{t("voucher-lists.balance")}</TableHead>
    </TableRow>
  );
}

function LedgerVoucherTotals({
  data,
  formatAmount,
  formatBal,
}: {
  data: LedgerVouchersData;
  formatAmount: ReturnType<typeof useLedgerVouchersState>["formatAmount"];
  formatBal: (balance: number) => string;
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <tfoot className="sticky bottom-0 z-20 bg-background">
      <TableRow className="border-t bg-muted/20 text-sm">
        <TableCell colSpan={3} className="text-end text-muted-foreground font-medium">
          {t("voucher-lists.openingBalance2")}
        </TableCell>
        <TableCell className="text-end font-mono text-muted-foreground">—</TableCell>
        <TableCell className="text-end font-mono text-muted-foreground">—</TableCell>
        <TableCell className="text-end font-mono">{formatBal(data.openingBalance)}</TableCell>
      </TableRow>
      <TableRow className="bg-muted/10 text-sm">
        <TableCell colSpan={3} className="text-end text-muted-foreground font-medium">
          {t("voucher-lists.currentTotal")}
        </TableCell>
        <TableCell className="text-end font-mono font-semibold">
          {data.totals.debit > 0 ? formatAmount(data.totals.debit) : "—"}
        </TableCell>
        <TableCell className="text-end font-mono font-semibold">
          {data.totals.credit > 0 ? formatAmount(data.totals.credit) : "—"}
        </TableCell>
        <TableCell className="text-end font-mono text-muted-foreground">—</TableCell>
      </TableRow>
      <TableRow className="bg-muted/30 font-bold text-sm">
        <TableCell colSpan={3} className="text-end text-muted-foreground font-semibold">
          {t("voucher-lists.currentBalance")}
        </TableCell>
        <TableCell className="text-end font-mono text-muted-foreground">—</TableCell>
        <TableCell className="text-end font-mono text-muted-foreground">—</TableCell>
        <TableCell className={`text-end font-mono ${data.closingBalance >= 0 ? "" : "text-destructive"}`}>
          {formatBal(data.closingBalance)}
        </TableCell>
      </TableRow>
    </tfoot>
  );
}

function LedgerVoucherRow({
  voucher,
  formatAmount,
  formatBal,
  formatShortDate,
  handleVoucherClick,
  isPhone,
}: Pick<ReturnType<typeof useLedgerVouchersState>, "formatAmount" | "formatShortDate" | "handleVoucherClick"> & {
  voucher: LedgerLine;
  formatBal: (balance: number) => string;
  isPhone: boolean;
}) {
  return (
    <TableRow
      className="cursor-pointer hover-elevate"
      onClick={() => handleVoucherClick(voucher.voucherId)}
      data-testid={`row-voucher-${voucher.voucherId}`}
    >
      <TableCell className="font-mono text-sm whitespace-nowrap">{formatShortDate(voucher.date)}</TableCell>
      <TableCell>
        <Badge variant="secondary" className={`text-xs ${voucherTypePillClass(voucher.voucherType, "")}`}>
          {voucher.voucherType}
        </Badge>
        {isPhone && <span className="block text-xs text-muted-foreground">{voucher.particulars}</span>}
      </TableCell>
      <TableCell className="text-sm hidden sm:table-cell">{voucher.particulars}</TableCell>
      <TableCell className="text-end font-mono text-sm">
        {voucher.debit > 0 ? formatAmount(voucher.debit) : <span className="text-muted-foreground">—</span>}
      </TableCell>
      <TableCell className="text-end font-mono text-sm">
        {voucher.credit > 0 ? formatAmount(voucher.credit) : <span className="text-muted-foreground">—</span>}
      </TableCell>
      <TableCell className="text-end font-mono text-sm">{formatBal(voucher.runningBalance)}</TableCell>
    </TableRow>
  );
}
