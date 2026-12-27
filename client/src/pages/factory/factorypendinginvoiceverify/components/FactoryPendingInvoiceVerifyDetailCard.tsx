import { formatNumber } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { ComparisonItem } from "../types";

import {
  FactoryPendingInvoiceVerifyComparisonSection,
  type Model,
} from "./FactoryPendingInvoiceVerifyComparisonSection";
import { FactoryPendingInvoiceVerifyLoadedBales } from "./FactoryPendingInvoiceVerifyLoadedBales";
import { FactorySalesMessage, factorySalesText } from "@/i18n/catalog/factory-sales";

export function FactoryPendingInvoiceVerifyDetailCard({ model }: { model: Model }) {
  const { statusFilter, setStatusFilter, verification } = model;
  return (
    <Card className="mb-6">
      <FactoryPendingInvoiceVerifyComparisonSection
        model={model}
        verification={verification}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
      />
      <CardContent>{renderMismatchDetails(model)}</CardContent>
    </Card>
  );
}

function renderMismatchDetails({
  verification,
  statusFilter,
  getStatusBadge,
  isAdminOrOwner,
  navigate,
}: Pick<Model, "verification" | "statusFilter" | "getStatusBadge" | "isAdminOrOwner" | "navigate">) {
  const comparisonMap = new Map<string, ComparisonItem>();
  (verification?.comparison || []).forEach((c) => comparisonMap.set(c.articleCode, c));

  // Keep the left mismatch table's Stock column consistent with
  // the Loaded Bales table. Extra loaded items are not proforma
  // lines, so their stock comes from the loaded-item summary.
  const loadedStockMap = new Map(
    (verification?.loadedItems || []).map((group) => [group.articleCode, group.stockQty ?? 0])
  );

  // Proforma lines that are not a perfect match
  const mismatchedProformaLines = (verification?.proformaLines || []).filter((line) => {
    const cmp = comparisonMap.get(line.articleCode);
    return !cmp || cmp.status !== "MATCH";
  });

  // Items loaded but never requested in the proforma
  const proformaCodes = new Set((verification?.proformaLines || []).map((l) => l.articleCode));
  const loadedNotRequested = (verification?.comparison || []).filter(
    (c) => c.status === "LOADED_NOT_IN_PROFORMA" && !proformaCodes.has(c.articleCode)
  );

  type LeftRow =
    | {
        kind: "proforma";
        line: (typeof mismatchedProformaLines)[0];
        status: ComparisonItem["status"] | undefined;
      }
    | { kind: "extra"; cmp: ComparisonItem };

  const statusSortOrder = (s: string | undefined) => {
    if (s === "OVER_LOADED") return 0;
    if (s === "UNDER_LOADED") return 1;
    if (s === "LOADED_NOT_IN_PROFORMA") return 2;
    return 3;
  };

  const allLeftRows: LeftRow[] = [
    ...mismatchedProformaLines.map((line) => ({
      kind: "proforma" as const,
      line,
      status: comparisonMap.get(line.articleCode)?.status,
    })),
    ...loadedNotRequested.map((cmp) => ({ kind: "extra" as const, cmp })),
  ]
    .sort((a, b) => {
      const sa = a.kind === "proforma" ? a.status : a.cmp.status;
      const sb = b.kind === "proforma" ? b.status : b.cmp.status;
      return statusSortOrder(sa) - statusSortOrder(sb);
    })
    .filter((row) => {
      if (statusFilter.size === 0) return true;
      const s = row.kind === "proforma" ? row.status : row.cmp.status;
      return s ? statusFilter.has(s) : false;
    });

  const mismatchRow = (row: LeftRow): MismatchRow => {
    if (row.kind === "extra") {
      const { cmp } = row;
      return {
        extra: true,
        articleCode: cmp.articleCode,
        productName: cmp.productName,
        expected: 0,
        loaded: cmp.loadedQty,
        status: cmp.status,
        stockQty: cmp.stockQty ?? loadedStockMap.get(cmp.articleCode) ?? 0,
      };
    }
    const { line } = row;
    const cmp = comparisonMap.get(line.articleCode);
    return {
      extra: false,
      articleCode: line.articleCode,
      productName: line.productName,
      expected: line.expectedQty,
      loaded: cmp?.loadedQty ?? 0,
      status: cmp?.status,
      stockQty: line.stockQty ?? 0,
    };
  };

  const getProformaRowClass = (articleCode: string) => {
    const cmp = comparisonMap.get(articleCode);
    if (!cmp) return "";
    if (cmp.status === "UNDER_LOADED" || cmp.status === "MISSING_FROM_LOADED") return "bg-destructive-soft";
    if (cmp.status === "OVER_LOADED") return "bg-success-soft";
    return "";
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div>
        <h3 className="font-semibold text-sm mb-3" data-testid="text-proforma-header">
          <FactorySalesMessage k="factory-sales.containerExpected" />{" "}
          <span className="text-muted-foreground font-normal">
            <FactorySalesMessage k="factory-sales.includingContainerOnlyAddition" />
          </span>
        </h3>
        {allLeftRows.length > 0 ? (
          <DataTable
            wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto max-sm:max-h-none max-sm:overflow-visible"
            columns={mismatchColumns(getStatusBadge, navigate)}
            rows={allLeftRows.map(mismatchRow)}
            rowKey={(row, index) => (row.extra ? `extra-${row.articleCode}` : index)}
            rowProps={(row) => ({
              className: row.extra ? "bg-warning-soft" : getProformaRowClass(row.articleCode),
              "data-testid": `row-proforma-${row.articleCode}`,
            })}
          />
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="text-no-proforma-mismatches">
            <FactorySalesMessage k="factory-sales.allExpectedContainerItems" />
          </p>
        )}
      </div>

      <FactoryPendingInvoiceVerifyLoadedBales
        verification={verification}
        isAdminOrOwner={isAdminOrOwner}
        navigate={navigate}
      />
    </div>
  );
}

interface MismatchRow {
  /** Loaded without being on the proforma. */
  extra: boolean;
  articleCode: string;
  productName: string;
  expected: number;
  loaded: number;
  status: ComparisonItem["status"] | undefined;
  stockQty: number;
}

function mismatchColumns(
  getStatusBadge: Model["getStatusBadge"],
  navigate: Model["navigate"]
): DataTableColumn<MismatchRow>[] {
  return [
    {
      id: "article",
      header: factorySalesText("factory-sales.article"),
      className: "font-mono text-sm",
      cellProps: (row) => (row.extra ? {} : { "data-testid": `text-proforma-article-${row.articleCode}` }),
      cell: (row) => row.articleCode,
    },
    {
      id: "product",
      header: factorySalesText("factory-sales.product"),
      className: "text-sm",
      cell: (row) => row.productName,
    },
    {
      id: "expected",
      header: factorySalesText("factory-sales.expected"),
      numeric: true,
      className: (row) => `font-mono ${row.extra ? "text-muted-foreground" : ""}`,
      cell: (row) => (row.extra ? "0" : formatNumber(Number(row.expected))),
    },
    {
      id: "loaded",
      header: factorySalesText("factory-sales.loaded"),
      numeric: true,
      className: "font-mono",
      cell: (row) => row.loaded,
    },
    {
      id: "remaining",
      header: factorySalesText("factory-sales.remaining2"),
      numeric: true,
      className: "font-mono",
      cell: (row) => <RemainingQuantity row={row} />,
    },
    {
      id: "status",
      header: factorySalesText("factory-sales.status"),
      cell: (row) => (row.status ? getStatusBadge(row.status) : null),
    },
    {
      id: "stock",
      header: factorySalesText("factory-sales.stock"),
      numeric: true,
      className: "font-mono",
      cellProps: (row) => ({ "data-testid": `text-stock-${row.articleCode}` }),
      cell: (row) => <StockQuantity row={row} navigate={navigate} />,
    },
  ];
}

function RemainingQuantity({ row }: { row: MismatchRow }) {
  if (row.extra) return <span className="text-warning-soft-foreground font-medium">+{formatNumber(row.loaded)}</span>;
  const remaining = row.expected - row.loaded;
  if (remaining > 0)
    return <span className="text-destructive-soft-foreground font-medium">{formatNumber(remaining)}</span>;
  if (remaining < 0)
    return <span className="text-success-soft-foreground font-medium">+{formatNumber(Math.abs(remaining))}</span>;
  return <span className="text-muted-foreground">0</span>;
}

function StockQuantity({ row, navigate }: { row: MismatchRow; navigate: Model["navigate"] }) {
  if (row.stockQty <= 0) return <span className="text-muted-foreground">0</span>;
  return (
    <button
      className="underline underline-offset-2 cursor-pointer hover-elevate rounded-sm px-0.5 text-foreground font-medium"
      onClick={() => {
        const p = new URLSearchParams({
          articleCode: row.articleCode,
          productName: row.productName,
          back: window.location.pathname + window.location.search,
        });
        navigate(`/factory/stock-bale-list?${p}`);
      }}
      data-testid={`button-stock-detail-${row.articleCode}`}
    >
      {row.stockQty}
    </button>
  );
}
