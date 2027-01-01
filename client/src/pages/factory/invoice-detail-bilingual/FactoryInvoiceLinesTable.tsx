import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
// Extracted from ./FactoryInvoiceDetail.tsx
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { useEscapeBack } from "@/hooks/use-escape-back";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import type { OrderLine } from "../factoryinvoicedetail/types";
import { invoiceLineColumns } from "./invoiceLineColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { DataTable } from "@/components/ui/data-table";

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
    if (!menus || phone) return undefined;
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
      {filtered && (
        <div className="print:hidden" data-testid="invoice-filtered-lines">
          <DataTable
            columns={invoiceLineColumns({ m, v, order, heading, readOnly: true })}
            rows={rows}
            rowKey={(line) => v.sortedLines.indexOf(line)}
            rowProps={(_, index) => ({ "data-testid": `row-filtered-invoice-line-${index}` })}
            emptyMessage={t("factory-sales.noInvoiceLinesMatch")}
            footerWhenEmpty
          />
        </div>
      )}
      {/* Paper always lists the whole invoice, whatever is filtered on screen, and leaves the totals out. */}
      <div className={filtered ? "hidden print:block" : undefined}>
        <DataTable
          columns={invoiceLineColumns({ m, v, order, heading: filtered ? plainHeading : heading })}
          rows={v.sortedLines}
          rowKey={(line, index) => `${line.articleCode ?? ""}-${index}`}
          rowProps={(_, index) => ({ "data-testid": `row-line-${index}` })}
          emptyMessage={<span data-testid="text-no-lines">{t("factory-sales.noOrderLines")}</span>}
          footerWhenEmpty
          className="print:[&_tfoot]:hidden"
        />
      </div>
    </PriceEditCard>
  );
}

const plainHeading = () => undefined;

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
