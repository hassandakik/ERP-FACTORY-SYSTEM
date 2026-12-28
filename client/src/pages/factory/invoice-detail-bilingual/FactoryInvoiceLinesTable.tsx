import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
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
import { FilteredInvoiceLines, InvoiceTotals } from "./FilteredInvoiceLines";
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
  const { menus, phone, filtered, rows, rules } = useInvoiceFilters({ m, v, order });
  const heading = (field: (typeof lineColumns.fields)[number]) => {
    const label = lineColumns.labels[field];
    if (!menus || phone) return label;
    return (
      <>
        <span className="print:hidden">{rules.render(field, "desktop")}</span>
        <span className="hidden print:inline">{label}</span>
      </>
    );
  };
  return (
    <PriceEditCard m={m}>
      {menus && phone && (
        <div className="px-3 pt-2 print:hidden">
          <ColumnFilterToolbar testId="factory-invoice-lines-filters" label={t("factory-sales.invoiceLineFilters")}>
            {lineColumns.fields.map((field) => (
              <span key={field}>{rules.render(field, "mobile")}</span>
            ))}
          </ColumnFilterToolbar>
        </div>
      )}
      {filtered && (
        <div
          className="flex items-center gap-3 px-3 py-2 text-xs print:hidden"
          data-testid="factory-invoice-lines-filtered"
        >
          <button type="button" className="underline" onClick={rules.clear}>
            {t("factory-sales.clearFilters")}
          </button>
          {m.canChange && <span>{t("factory-sales.readOnlyFilteredView")}</span>}
        </div>
      )}
      <Table mobileLayout="cards">
        {renderTableHeader(m, v, order, heading)}
        {filtered && <FilteredInvoiceLines m={m} v={v} rows={rows} />}
        <OriginalLines m={m} v={v} order={order} filtered={filtered} />
        <InvoiceTotals rows={rows} showPrices={m.isAdmin} />
      </Table>
    </PriceEditCard>
  );
}

type InvoiceHeading = (field: (typeof lineColumns.fields)[number]) => ReactNode;
function renderTableHeader(
  m: FactoryInvoiceDetailPageModel,
  v: FactoryInvoiceView,
  order: import("../factoryinvoicedetail/types").OrderDetail,
  heading: InvoiceHeading
) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="w-[50px]">#</TableHead>
        <TableHead>{heading("article")}</TableHead>
        <TableHead>{heading("name")}</TableHead>
        <TableHead className="text-end">{heading("quantity")}</TableHead>
        <TableHead className="text-end">{heading("weightPerBale")}</TableHead>
        <TableHead className="text-end">{heading("weight")}</TableHead>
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

function OriginalLines({
  m,
  v,
  order,
  filtered,
}: Parameters<typeof FactoryInvoiceLinesTable>[0] & { filtered: boolean }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableBody className={filtered ? "!hidden print:!table-row-group" : undefined}>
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
  );
}

function useInvoiceFilters({ m, v, order }: Parameters<typeof FactoryInvoiceLinesTable>[0]) {
  const { selectedCompany } = useCompany();
  const canFilter =
    !!selectedCompany?.id &&
    Number(order.companyId) === selectedCompany.id &&
    (v.isFinalized || v.isVerifiedStatus) &&
    !m.editingArticleCode &&
    !m.repriceArticleMutation.isPending;
  const phone = useErpPhoneLayout();
  const rules = useLoadedTableColumnMenus(
    canFilter ? v.sortedLines : [],
    lineColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, order.id, order.status, canFilter]),
    "factory-invoice-lines"
  );
  const filtered = canFilter && rules.active;
  const menus = canFilter && v.sortedLines.length > 0;
  const rows = filtered ? rules.filteredRows : v.sortedLines;
  return { menus, phone, filtered, rows, rules };
}
