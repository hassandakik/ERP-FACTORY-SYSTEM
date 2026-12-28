import type { ClientErrorLike } from "@/lib/clientError";
import type { OrderBale } from "@/pages/factory/invoice-create/FactoryInvoiceCreateTypes";
import type { UseMutationResult } from "@tanstack/react-query";
// Extracted from ./FactoryInvoiceCreate.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Trash2, ScanLine } from "lucide-react";
import { EmptyState } from "@/components/ui/page-state";
import { useFactoryInvoiceCreateState } from "./useFactoryInvoiceCreateState";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

function ScannedBalesHeader({ count }: { count: number }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3">
      <h2 className="flex items-center gap-2 text-base font-semibold" data-testid="text-bales-header">
        <ScanLine className="h-4 w-4 text-primary" aria-hidden="true" />
        {t("factory-sales.scannedBales")}
      </h2>
      <Badge variant="secondary" data-testid="badge-bale-count">
        {tNode("factory-sales.bales4", { count })}
      </Badge>
    </div>
  );
}

export function FactoryInvoiceCreateContent({
  activeProforma,
  bales,
  groupedBales,
  removeBaleMutation,
  subtotal,
}: Pick<
  ReturnType<typeof useFactoryInvoiceCreateState>,
  "activeProforma" | "bales" | "groupedBales" | "removeBaleMutation" | "subtotal"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="lg:w-[60%] flex flex-col min-h-0">
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ScannedBalesHeader count={bales.length} />

        <div className="flex-1 overflow-y-auto p-4">
          {Object.keys(groupedBales).length === 0 ? (
            <NoBalesScannedYetSection />
          ) : (
            <div className="space-y-4">
              {Object.values(groupedBales).map((group) => (
                <div key={group.articleCode} data-testid={`group-article-${group.articleCode}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
                    <ArticleSection group={group} />
                    <div className="flex items-center gap-3 text-sm text-muted-foreground">
                      <span>{tNode("factory-sales.qty2", { count: group.bales.length })}</span>
                      <span>
                        {tNode("factory-sales.wt", {
                          totalWeight: formatNumber(group.totalWeight, {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          }),
                        })}
                      </span>
                      {(() => {
                        const pfl = activeProforma?.lines.find((l) => l.articleCode === group.articleCode);
                        const isPerKg = pfl?.pricingMode === "per_kg";
                        return isPerKg ? (
                          <span className="font-mono text-xs text-muted-foreground">
                            @
                            {formatNumber(parseFloat(pfl?.pricePerKg || "0"), {
                              minimumFractionDigits: 3,
                              maximumFractionDigits: 3,
                            })}
                            /kg
                          </span>
                        ) : (
                          <span className="font-mono">
                            @{formatNumber(group.pricePerBale, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                          </span>
                        );
                      })()}
                      <span className="font-mono font-semibold text-foreground">
                        {formatNumber(group.totalPrice, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                  {/* No header row: phone cards take their labels from the cells themselves. */}
                  <Table mobileLayout="cards">
                    <TableBody>
                      {group.bales.map((bale) => (
                        <TableRow key={bale.id} data-testid={`row-bale-${bale.id}`}>
                          <TableCell
                            className="font-mono text-sm"
                            data-label="Reference"
                            data-testid={`text-bale-ref-${bale.id}`}
                          >
                            {bale.referenceNumber}
                          </TableCell>
                          <TableCell className="text-end text-sm text-muted-foreground" data-label="Weight">
                            {tNode("factory-sales.kg6", {
                              weight: formatNumber(parseFloat(bale.weight || "0"), {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              }),
                            })}
                          </TableCell>
                          <TableCell
                            className="text-end font-mono text-sm"
                            data-label="Price"
                            data-testid={`text-bale-price-${bale.id}`}
                          >
                            {formatNumber(parseFloat(bale.totalPrice || "0"), {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                            })}
                          </TableCell>
                          <TableCell className="w-[40px]">
                            <RemoveBaleButton removeBaleMutation={removeBaleMutation} bale={bale} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
            </div>
          )}
        </div>

        {bales.length > 0 && (
          <div className="border-t pt-3 mt-3 flex items-center justify-between gap-2">
            <span className="font-medium">{t("factory-sales.subtotal")}</span>
            <span className="font-mono font-semibold text-lg" data-testid="text-subtotal">
              {formatNumber(subtotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
            </span>
          </div>
        )}
      </Card>
    </div>
  );
}

function RemoveBaleButton({
  removeBaleMutation,
  bale,
}: {
  removeBaleMutation: UseMutationResult<void, ClientErrorLike, number, unknown>;
  bale: OrderBale;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => removeBaleMutation.mutate(bale.id)}
      disabled={removeBaleMutation.isPending}
      aria-label={t("factory-sales.removeBale", {
        referenceNumber: String(bale.referenceNumber),
      })}
      data-testid={`button-remove-bale-${bale.id}`}
    >
      <Trash2 className="h-3 w-3" />
    </Button>
  );
}

function NoBalesScannedYetSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <EmptyState
      icon={ScanLine}
      title={t("factory-sales.noBalesScannedYet")}
      description={t("factory-sales.selectACustomerAnd")}
      className="border-0"
      data-testid="text-no-bales"
    />
  );
}

function ArticleSection({
  group,
}: {
  group: {
    articleCode: string;
    productName: string;
    bales: OrderBale[];
    totalWeight: number;
    totalPrice: number;
    pricePerBale: number;
  };
}) {
  return (
    <div className="flex items-center gap-2">
      <Badge variant="outline" data-testid={`badge-article-${group.articleCode}`}>
        {group.articleCode}
      </Badge>
      <span className="text-sm font-medium">{group.productName}</span>
    </div>
  );
}
