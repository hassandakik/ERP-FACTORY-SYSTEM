import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryInvoiceDetail.tsx
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pencil } from "lucide-react";
import { useEscapeBack } from "@/hooks/use-escape-back";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { formatNumber } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import { FilteredInvoiceLines } from "./FilteredInvoiceLines";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

const lineColumns = defineLoadedTableColumns(
  ["article", "name", "quantity", "weightPerBale", "weight"] as const,
  labelSet(
    {
      article: "factory-sales.articleCode",
      name: "factory-sales.baleName",
      quantity: "factory-sales.qty",
      weightPerBale: "factory-sales.weightBale",
      weight: "factory-sales.totalWeight",
    },
    factorySalesText
  ),
  { article: "text", name: "text", quantity: "number", weightPerBale: "number", weight: "number" },
  {
    article: (r: OrderLine) => r.articleCode || null,
    name: (r: OrderLine) => r.baleName || null,
    quantity: (r: OrderLine) => String(r.qty),
    weightPerBale: (r: OrderLine) => String(Number(r.weightPerBale || 0)),
    weight: (r: OrderLine) => String(Number(r.totalWeight || 0)),
  }
);

/** The lines card; Escape cancels an open price edit (the shared handler would blur the input, which saves it). */
function PriceEditCard({ m, children }: { m: FactoryInvoiceDetailPageModel; children: ReactNode }) {
  useEscapeBack(m.editingArticleCode ? m.cancelEdit : null, { priority: "layer" });
  return <Card className="mb-6">{children}</Card>;
}

export function FactoryInvoiceLinesTable({
  m,
  v,
  order,
}: {
  m: FactoryInvoiceDetailPageModel;
  v: FactoryInvoiceView;
  order: NonNullable<FactoryInvoiceDetailPageModel["order"]>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  const canFilter =
    !!selectedCompany?.id &&
    Number(order.companyId) === selectedCompany.id &&
    (v.isFinalized || v.isVerifiedStatus) &&
    !m.editingArticleCode &&
    !m.repriceArticleMutation.isPending;
  const rules = useToolbarColumnRules(
    canFilter ? v.sortedLines : [],
    lineColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, order.id, order.status, canFilter]),
    "factory-invoice-lines",
    t("factory-sales.invoiceLineFilters")
  );
  const filtered = canFilter && rules.active;
  return (
    <PriceEditCard m={m}>
      <div className="px-3 pt-2 print:hidden">{rules.controls}</div>
      {filtered && <FilteredInvoiceLines m={m} v={v} rows={rules.filteredRows} />}
      {/* Preserve original full invoice rows, their order, and the existing print rendering. */}
      <div className={filtered ? "hidden print:block" : undefined}>
        <Table mobileLayout="cards">
          {renderTableHeader(m, v, order)}
          <TableBody>
            {v.sortedLines.length === 0
              ? renderEmptyInvoice(m)
              : v.sortedLines.map((line, idx) => (
                  <TableRow key={`${line.articleCode ?? ""}-${idx}`} data-testid={`row-line-${idx}`}>
                    <TableCell className="text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="font-mono text-sm" data-testid={`text-article-code-${idx}`}>
                      {line.articleCode}
                    </TableCell>
                    <TableCell data-testid={`text-bale-name-${idx}`}>
                      <ClickToSeeAllButton m={m} line={line} idx={idx} />
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-qty-${idx}`}>
                      {line.qty}
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-weight-per-bale-${idx}`}>
                      {formatNumber(Number(line.weightPerBale || 0), {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-total-weight-${idx}`}>
                      {formatNumber(Number(line.totalWeight || 0), {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    {m.isAdmin &&
                      (() => {
                        const isPerKg = line.pricingMode === "per_kg";
                        const pkgRateInv = line.pricePerKg || 0;
                        const displayRate = isPerKg
                          ? Number(line.totalPrice) > 0 && Number(line.totalWeight) > 0
                            ? Number(line.totalPrice) / Number(line.totalWeight)
                            : pkgRateInv
                          : Number(line.pricePerBale || 0);
                        return (
                          <TableCell
                            className={`text-end font-mono${m.hideExportSelling ? " print:hidden" : ""}`}
                            data-testid={`text-price-per-bale-${idx}`}
                          >
                            {(v.isVerifiedStatus || order.status === "FINALIZED") && !isPerKg ? (
                              m.editingArticleCode === line.articleCode ? (
                                <NumericInput
                                  ref={m.inputRef}
                                  min="0"
                                  step="any"
                                  value={m.editValue}
                                  onChange={(e) => m.setEditValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") m.commitEdit(line.articleCode);
                                    if (e.key === "Escape") m.cancelEdit();
                                  }}
                                  onBlur={() => m.commitEdit(line.articleCode)}
                                  className="h-7 w-28 text-end font-mono p-1 ms-auto"
                                  disabled={m.repriceArticleMutation.isPending}
                                  data-testid={`input-price-${idx}`}
                                />
                              ) : (
                                <button
                                  onClick={() => m.startEdit(line.articleCode, line.pricePerBale)}
                                  disabled={!m.canChange}
                                  className="group flex items-center justify-end gap-1 w-full hover-elevate rounded-md px-1 py-0.5"
                                  data-testid={`button-edit-price-${idx}`}
                                  title={m.recordChanges.reason ?? t("factory-sales.clickToEditPrice")}
                                >
                                  <span>
                                    {formatNumber(displayRate, { minimumFractionDigits: 0, maximumFractionDigits: 4 })}
                                  </span>
                                  <Pencil className="h-3 w-3 text-muted-foreground invisible group-hover:visible touch:visible" />
                                </button>
                              )
                            ) : (
                              formatNumber(displayRate, { minimumFractionDigits: 0, maximumFractionDigits: 4 })
                            )}
                          </TableCell>
                        );
                      })()}
                    {m.isAdmin && (
                      <TableCell
                        className={`text-end font-mono font-semibold${m.hideExportSelling ? " print:hidden" : ""}`}
                        data-testid={`text-total-price-${idx}`}
                      >
                        {formatNumber(Number(line.totalPrice || 0), {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
    </PriceEditCard>
  );
}

function renderTableHeader(
  m: FactoryInvoiceDetailPageModel,
  v: FactoryInvoiceView,
  order: import("../factoryinvoicedetail/types").OrderDetail
) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="w-[50px]">#</TableHead>
        <TableHead>
          <FactorySalesMessage k="factory-sales.articleCode" />
        </TableHead>
        <TableHead>
          <FactorySalesMessage k="factory-sales.baleName" />
        </TableHead>
        <TableHead className="text-end">
          <FactorySalesMessage k="factory-sales.qty" />
        </TableHead>
        <TableHead className="text-end">
          <FactorySalesMessage k="factory-sales.weightBale" />
        </TableHead>
        <TableHead className="text-end">
          <FactorySalesMessage k="factory-sales.totalWeight" />
        </TableHead>
        {m.isAdmin &&
          (() => {
            const anyPerKg = v.sortedLines.some((l) => l.pricingMode === "per_kg");
            return (
              <TableHead className={`text-right${m.hideExportSelling ? " print:hidden" : ""}`}>
                {anyPerKg ? factorySalesText("factory-sales.priceKg") : factorySalesText("factory-sales.priceBale2")}
                {(v.isVerifiedStatus || order.status === "FINALIZED") && (
                  <Pencil className="inline ms-1 h-3 w-3 text-muted-foreground" />
                )}
              </TableHead>
            );
          })()}
        {m.isAdmin && (
          <TableHead className={`text-right${m.hideExportSelling ? " print:hidden" : ""}`}>
            <FactorySalesMessage k="factory-sales.totalPrice" />
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
  );
}

function renderEmptyInvoice(m: FactoryInvoiceDetailPageModel) {
  return (
    <TableRow>
      <TableCell
        colSpan={m.isAdmin ? 8 : 6}
        className="text-center text-muted-foreground py-6"
        data-testid="text-no-lines"
      >
        <FactorySalesMessage k="factory-sales.noOrderLines" />
      </TableCell>
    </TableRow>
  );
}

function ClickToSeeAllButton({ m, line, idx }: { m: FactoryInvoiceDetailPageModel; line: OrderLine; idx: number }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <button
      className="text-start hover-elevate rounded-md px-1 -mx-1 py-0.5 font-medium underline-offset-2 hover:underline"
      onClick={() => m.setBaleRefArticle({ code: line.articleCode, name: line.baleName })}
      data-testid={`button-bale-refs-${idx}`}
      title={t("factory-sales.clickToSeeAll")}
    >
      {line.baleName}
    </button>
  );
}
