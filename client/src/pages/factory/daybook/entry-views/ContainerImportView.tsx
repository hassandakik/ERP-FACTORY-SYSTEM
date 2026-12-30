/**
 * CONTAINER_IMPORT detail view: goods, freight, commission and supplier balance.
 *
 * Extracted from ViewEntryModal, where it was an early-return branch. The
 * branch declared no hooks, so this is a straight move behind a props
 * boundary rather than a behavioural change.
 */
import { currencyAmountPrefix } from "@shared/currencyCatalog";
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/format";
import type { ContainerImportDetail, DaybookEntry, DisplayDate, Navigate, SupplierBalance } from "./types";
import { apiNumber } from "./types";
import { ContainerImportTotal } from "./ContainerImportTotal";
import { resolveContainerImportTotals } from "./containerImportAmounts";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function ContainerImportView({
  entry,
  containerDetail,
  supplierBalance,
  onClose,
  formatDisplayDate,
  onNavigate,
}: {
  entry: DaybookEntry;
  containerDetail: ContainerImportDetail | null | undefined;
  supplierBalance: SupplierBalance | null | undefined;
  onClose: () => void;
  formatDisplayDate: DisplayDate;
  onNavigate: Navigate;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const projection = useUsdReportProjection();
  const c = containerDetail;
  const csym = c ? currencyAmountPrefix(c.currencyCode || "USD") : "$";
  const totalKg = c ? apiNumber(c.totalKg || "0") : 0;
  const ratePerKg = c ? apiNumber(c.ratePerKg || "0") : 0;
  const goodsTotal = totalKg * ratePerKg;
  const { balanceUsd, freight, commission } = computeLandedAmounts(c, supplierBalance);

  const rowClass = () =>
    !c ? (
      <p className="text-sm text-muted-foreground">{t("factory-books.loadingContainerDetails")}</p>
    ) : (
      <>
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <p className="font-semibold text-base">{c.supplierName || t("factory-books.unknownSupplier")}</p>
            {balanceUsd !== null && (
              <p className="text-sm text-muted-foreground mt-0.5">
                {tNode("factory-books.balance", {
                  projection: (
                    <span className="font-mono font-medium text-foreground">
                      {formatProjectedUsd(projection, balanceUsd, 0, 2)}
                    </span>
                  ),
                })}
              </p>
            )}
            <p className="text-xs text-muted-foreground mt-0.5">
              {tNode("factory-books.container", { containerNumber: c.containerNumber })}
            </p>
            {c.origin && (
              <p className="text-xs text-muted-foreground">{tNode("factory-books.origin", { origin: c.origin })}</p>
            )}
            {totalKg > 0 && apiNumber(c.actualReceivedKg || "0") < totalKg && (
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="text-xs text-muted-foreground">{t("factory-books.totalKgImported")}</span>
                <span className="font-mono text-sm font-semibold">
                  {tNode("factory-books.kg3", { totalKg: formatNumber(totalKg) })}
                </span>
                {apiNumber(c.actualReceivedKg || "0") === 0 ? (
                  <Badge variant="warning" className="text-xs">
                    {t("factory-books.pending")}
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {tNode("factory-books.kgReceived", { apiNumber: formatNumber(apiNumber(c.actualReceivedKg)) })}
                  </span>
                )}
              </div>
            )}
          </div>
          <Button
            size="sm"
            variant="default"
            onClick={() => {
              onClose();
              onNavigate(`/factory/containers?edit=${entry.referenceId}`);
            }}
            data-testid="button-open-container"
          >
            {t("factory-books.open")}
          </Button>
        </div>
      </>
    );
  const renderTd = (activeC: NonNullable<typeof c>) => (
    <td className="px-3 py-2 text-end font-mono font-medium">
      {currencyAmountPrefix(activeC.freightCurrencyCode || activeC.currencyCode || "USD")}
      {formatNumber(freight)}
    </td>
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("factory-books.transactionDetails")}</DialogTitle>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {/* Supplier card */}
        <div className="rounded-md border p-4 space-y-2">{rowClass()}</div>
        {/* Cost breakdown table */}
        {c && (
          <div className="rounded-md border overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <ItemSection />
              <tbody>
                {/* Goods row */}
                <tr className="border-b">
                  <td className="px-3 py-2 font-medium">{t("factory-books.goodsRawStock")}</td>
                  <td className="px-3 py-2 text-end font-mono text-muted-foreground">
                    {tNode("factory-books.kg3", { totalKg: formatNumber(totalKg) })}
                  </td>
                  <td className="px-3 py-2 text-end font-mono text-muted-foreground">
                    {csym}
                    {formatNumber(ratePerKg)}/kg
                  </td>
                  <td className="px-3 py-2 text-end font-mono font-medium">
                    {csym}
                    {formatNumber(goodsTotal)}
                  </td>
                </tr>
                {/* Freight row */}
                {freight > 0 && (
                  <tr className="border-b">
                    <td className="px-3 py-2 font-medium">{t("factory-books.freight")}</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">—</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">—</td>
                    {renderTd(c)}
                  </tr>
                )}
                {/* Commission row */}
                {commission > 0 && (
                  <tr className="border-b">
                    <td className="px-3 py-2 font-medium">{t("factory-books.commission")}</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">—</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">—</td>
                    <td className="px-3 py-2 text-end font-mono font-medium">
                      {currencyAmountPrefix(c.commissionCurrencyCode || c.currencyCode || "USD")}
                      {formatNumber(commission)}
                    </td>
                  </tr>
                )}
                {/* Actual received KG info */}
                {apiNumber(c.actualReceivedKg || "0") > 0 && apiNumber(c.actualReceivedKg || "0") !== totalKg && (
                  <tr className="border-b bg-muted/20">
                    <td className="px-3 py-2 text-muted-foreground text-xs" colSpan={2}>
                      {t("factory-books.actualReceived")}
                    </td>
                    <td className="px-3 py-2 text-end text-xs text-muted-foreground font-mono" colSpan={2}>
                      {tNode("factory-books.kg4", { apiNumber: formatNumber(apiNumber(c.actualReceivedKg)) })}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-muted/50 font-bold border-t">
                  <td className="px-3 py-2" colSpan={3}>
                    {t("factory-books.grandTotal")}
                  </td>
                  <td className="px-3 py-2 text-end font-mono">
                    <ContainerImportTotal totals={resolveContainerImportTotals(c)} projection={projection} />
                  </td>
                </tr>
              </tfoot>
            </MobileCardsTable>
          </div>
        )}
      </div>
    </>
  );
}

function ItemSection() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <thead>
      <tr className="bg-muted/40 border-b">
        <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.item")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.qtyKg")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.rate")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.total")}
        </th>
      </tr>
    </thead>
  );
}

function computeLandedAmounts(
  c: ContainerImportDetail | null | undefined,
  supplierBalance: SupplierBalance | null | undefined
) {
  const freight = c ? apiNumber(c.freight || "0") : 0;
  const commission = c ? apiNumber(c.commissionAmount || "0") : 0;
  const balanceValue = supplierBalance?.balance ?? supplierBalance?.outstandingUsd;
  const balanceUsd = balanceValue == null ? null : apiNumber(balanceValue);
  return { balanceUsd, freight, commission };
}
