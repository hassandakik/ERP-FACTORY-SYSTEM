/**
 * LOADING_CREATED detail view: the container loading manifest.
 *
 * Extracted from ViewEntryModal, where it was an early-return branch. The
 * branch declared no hooks, so this is a straight move behind a props
 * boundary rather than a behavioural change.
 */
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import type {
  BadgeVariant,
  DaybookEntry,
  DisplayDate,
  LoadingBale,
  LoadingLine,
  LoadingOrder,
  Navigate,
} from "./types";
import { apiNumber } from "./types";
import { ViewUsd } from "@/components/ViewUsd";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { LoadingFinancialSummary } from "./LoadingFinancialSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, FactoryBooksMessage, factoryBooksText } from "@/i18n/catalog/factory-books";

export function LoadingCreatedView({
  entry,
  onClose,
  formatDisplayDate,
  loadingOrder,
  badgeVariant,
  badgeClass,
  onNavigate,
}: {
  entry: DaybookEntry;
  onClose: () => void;
  formatDisplayDate: DisplayDate;
  loadingOrder: LoadingOrder | null | undefined;
  badgeVariant: BadgeVariant;
  badgeClass: string | undefined;
  onNavigate: Navigate;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const lo = loadingOrder;
  const lines: LoadingLine[] = lo?.lines ?? [];
  const balesList: LoadingBale[] = lo?.bales ?? [];
  const n = apiNumber;

  const expectedBalesTotal = lines.reduce((s: number, l) => s + apiNumber(l.quantity), 0);
  const scannedBales = balesList.length;
  const totalWeightKg = balesList.reduce((s: number, b) => s + n(b.weight), 0);
  const grandTotal = lo ? n(lo.grandTotal) : 0;
  const subtotalBales = lo ? n(lo.subtotalBales) : 0;
  const freightAmount = lo ? n(lo.freightAmount) : 0;

  const renderButton = (activeLo: NonNullable<typeof lo>) => (
    <div className="rounded-md border p-4 space-y-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="font-semibold text-base">
            {activeLo.customerName || t("factory-books.customer", { customerId: String(activeLo.customerId) })}
          </p>
          {activeLo.customerCode && <p className="text-xs text-muted-foreground font-mono">{activeLo.customerCode}</p>}
          {activeLo.destination && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {tNode("factory-books.destination", { destination: activeLo.destination })}
            </p>
          )}
          {activeLo.containerNotes && (
            <p className="text-xs text-muted-foreground mt-0.5 italic">{activeLo.containerNotes}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="secondary" className="text-xs">
            {activeLo.status}
          </Badge>
          <Button
            size="sm"
            variant="default"
            onClick={() => {
              onClose();
              onNavigate(`/factory/customer-orders`);
            }}
            data-testid="button-open-loading-order"
          >
            {t("factory-books.open")}
          </Button>
        </div>
      </div>
      {activeLo.proformaName && (
        <p className="text-xs text-muted-foreground">
          {tNode("factory-books.proforma", {
            proformaName: <span className="font-medium text-foreground">{activeLo.proformaName}</span>,
          })}
        </p>
      )}
      {activeLo.loadingStartedAt && (
        <p className="text-xs text-muted-foreground">
          {tNode("factory-books.loadingStarted", { loadingStartedAt: formatDisplayDate(activeLo.loadingStartedAt) })}
        </p>
      )}
    </div>
  );
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>{t("factory-books.loadingStarted2")}</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            {t("factory-books.loadingStarted2")}
          </Badge>
        </div>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {!lo ? (
          <p className="text-sm text-muted-foreground">{t("factory-books.loadingOrderDetails")}</p>
        ) : (
          <>
            {/* Customer + status card */}
            {renderButton(lo)}

            {/* Stats grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                <p className="text-xs text-muted-foreground">{t("factory-books.expectedBales")}</p>
                <p className="font-semibold font-mono text-lg">{expectedBalesTotal > 0 ? expectedBalesTotal : "—"}</p>
              </div>
              <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                <p className="text-xs text-muted-foreground">{t("factory-books.scannedBales")}</p>
                <p className="font-semibold font-mono text-lg">{scannedBales}</p>
              </div>
              <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
                <p className="text-xs text-muted-foreground">{t("factory-books.totalWeight")}</p>
                <p className="font-semibold font-mono text-lg">
                  {totalWeightKg > 0
                    ? t("factory-books.kg5", { totalWeightKg: String(formatNumber(totalWeightKg)) })
                    : "—"}
                </p>
              </div>
            </div>

            {/* Order lines (proforma lines / article breakdown) */}
            {lines.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
                  {tNode("factory-books.orderLines", { count: lines.length })}
                </p>
                <div className="rounded-md border overflow-hidden">
                  <MobileCardsTable className="w-full text-sm">
                    <ArticleSection />
                    <tbody>
                      {lines.map((l, i: number) => {
                        const qty = apiNumber(l.quantity);
                        const price = n(l.pricePerBale);
                        const total = n(l.totalPrice) || qty * price;
                        return (
                          <tr key={l.id ?? i} className="border-b last:border-0">
                            <td className="px-3 py-2">
                              <p className="font-medium font-mono text-xs">{l.articleCode || "—"}</p>
                              {l.productName && <p className="text-xs text-muted-foreground">{l.productName}</p>}
                            </td>
                            <td className="px-3 py-2 text-end font-mono">{qty}</td>
                            <td className="px-3 py-2 text-end font-mono text-muted-foreground">
                              {price > 0 ? <ViewUsd value={price} precision={[0, 2]} /> : "—"}
                            </td>
                            <td className="px-3 py-2 text-end font-mono font-medium">
                              {total > 0 ? <ViewUsd value={total} precision={[0, 2]} /> : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {lines.length > 1 && expectedBalesTotal > 0 && (
                      <tfoot>
                        <tr className="bg-muted/50 border-t font-semibold">
                          <td className="px-3 py-2 text-xs">{t("factory-books.total")}</td>
                          <td className="px-3 py-2 text-end font-mono">{expectedBalesTotal}</td>
                          <td />
                          <td className="px-3 py-2 text-end font-mono">
                            {subtotalBales > 0 ? <ViewUsd value={subtotalBales} precision={[0, 2]} /> : "—"}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </MobileCardsTable>
                </div>
              </div>
            )}

            {/* When no proforma lines exist, show scanned bales grouped by product */}
            {expectedBales(lines, balesList)}

            <LoadingFinancialSummary {...{ grandTotal, subtotalBales, freightAmount }} />
          </>
        )}
      </div>
    </>
  );
}

function ArticleSection() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <thead>
      <tr className="bg-muted/40 border-b">
        <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.article")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.qtyBales")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.priceBale")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t("factory-books.total")}
        </th>
      </tr>
    </thead>
  );
}

function expectedBales(lines: LoadingLine[], balesList: LoadingBale[]) {
  return (
    lines.length === 0 &&
    balesList.length > 0 && (
      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
          <FactoryBooksMessage k="factory-books.scannedBalesByItem" params={{ count: balesList.length }} />
        </p>
        <div className="rounded-md border overflow-hidden">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <FactoryBooksMessage k="factory-books.item" />
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <FactoryBooksMessage k="factory-books.bales2" />
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  <FactoryBooksMessage k="factory-books.weightKg" />
                </th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(
                balesList.reduce((acc: Record<string, { count: number; weight: number }>, b) => {
                  const key = b.productName || b.baleName || b.articleCode || factoryBooksText("factory-books.unknown");
                  if (!acc[key]) acc[key] = { count: 0, weight: 0 };
                  acc[key].count += 1;
                  acc[key].weight += apiNumber(b.weight ?? b.weightKg);
                  return acc;
                }, {})
              )
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([name, stats]) => (
                  <tr key={name} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{name}</td>
                    <td className="px-3 py-2 text-end font-mono">{stats.count}</td>
                    <td className="px-3 py-2 text-end font-mono text-muted-foreground">{formatNumber(stats.weight)}</td>
                  </tr>
                ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t font-semibold">
                <td className="px-3 py-2 text-xs">
                  <FactoryBooksMessage k="factory-books.total" />
                </td>
                <td className="px-3 py-2 text-end font-mono">{balesList.length}</td>
                <td className="px-3 py-2 text-end font-mono text-muted-foreground">
                  {formatNumber(balesList.reduce((sum: number, b) => sum + apiNumber(b.weight ?? b.weightKg), 0))}
                </td>
              </tr>
            </tfoot>
          </MobileCardsTable>
        </div>
      </div>
    )
  );
}
