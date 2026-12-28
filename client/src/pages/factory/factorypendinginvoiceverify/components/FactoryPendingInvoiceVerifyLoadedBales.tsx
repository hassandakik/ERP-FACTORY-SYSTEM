import { formatNumber, formatCount } from "@/lib/format";
import type { DataTableColumn } from "@/components/ui/data-table";
import type { LoadedGroup } from "../types";
// Extracted from ./FactoryPendingInvoiceVerifyDetailCard.tsx
import { DataTable } from "@/components/ui/data-table";

import type { VerificationSummary } from "@/pages/factory/factorypendinginvoiceverify/types";
import { type Model } from "./FactoryPendingInvoiceVerifyComparisonSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage, factorySalesText } from "@/i18n/catalog/factory-sales";
import { sumRows } from "@/lib/sumRows";

type PendingInvoiceVerifyLoadedBalesRow = { group: LoadedGroup; unitRate: number; displayTotal: number };

const ARTICLE_TO_WEIGHT_KG_COLUMNS: DataTableColumn<PendingInvoiceVerifyLoadedBalesRow>[] = [
  {
    id: "article",
    header: <FactorySalesMessage k="factory-sales.article" />,
    className: "font-mono text-sm",
    cellProps: ({ group }) => ({ "data-testid": `text-loaded-article-${group.articleCode}` }),
    cell: ({ group }) => group.articleCode,
  },
  {
    id: "product",
    header: <FactorySalesMessage k="factory-sales.product" />,
    className: "text-sm",
    cell: ({ group }) => group.productName,
  },
  {
    id: "qty",
    header: <FactorySalesMessage k="factory-sales.qty" />,
    numeric: true,
    className: "font-mono",
    cell: ({ group }) => group.qty,
    total: (rows) => formatCount(sumRows(rows, ({ group }) => group.qty)),
  },
  {
    id: "weightKg",
    header: <FactorySalesMessage k="factory-sales.weightKg" />,
    numeric: true,
    className: "font-mono",
    cell: ({ group }) => formatNumber(group.totalWeight || 0),
    total: (rows) => formatNumber(sumRows(rows, ({ group }) => group.totalWeight)),
  },
];

const TOTAL_PRICE_COLUMN: DataTableColumn<PendingInvoiceVerifyLoadedBalesRow> = {
  id: "totalPrice",
  header: <FactorySalesMessage k="factory-sales.totalPrice" />,
  numeric: true,
  className: "font-mono font-semibold",
  cell: ({ displayTotal }) => formatNumber(displayTotal),
  total: (rows) => formatNumber(sumRows(rows, ({ displayTotal }) => displayTotal)),
};

export function FactoryPendingInvoiceVerifyLoadedBales({
  verification,
  isAdminOrOwner,
  navigate,
}: {
  verification: VerificationSummary | undefined;
  isAdminOrOwner: boolean;
  navigate: { model: Model }["model"]["navigate"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div>
      <h3 className="font-semibold text-sm mb-3" data-testid="text-loaded-header">
        {t("factory-sales.loadedBales")}
      </h3>
      {verification?.loadedItems && verification.loadedItems.length > 0 ? (
        <DataTable
          columns={[
            ...ARTICLE_TO_WEIGHT_KG_COLUMNS,
            isAdminOrOwner && {
              id: "perKg",
              header: verification.loadedItems.some((g) => g.pricingMode === "per_kg")
                ? factorySalesText("factory-sales.priceKg")
                : factorySalesText("factory-sales.price"),
              numeric: true,
              className: "font-mono",
              cell: ({ unitRate }) => formatNumber(unitRate),
            },
            isAdminOrOwner && TOTAL_PRICE_COLUMN,
            {
              id: "stock",
              header: t("factory-sales.stock"),
              numeric: true,
              headerClassName: "text-teal-500 dark:text-teal-400",
              className: "font-mono text-teal-600 dark:text-teal-400",
              cellProps: ({ group }) => ({ "data-testid": `text-loaded-stock-${group.articleCode}` }),
              cell: ({ group }) =>
                (group.stockQty ?? 0) > 0 ? (
                  <button
                    className="underline underline-offset-2 cursor-pointer hover-elevate rounded-sm px-0.5 text-teal-600 dark:text-teal-400 font-medium"
                    onClick={() => {
                      const p = new URLSearchParams({
                        articleCode: group.articleCode,
                        productName: group.productName,
                        back: window.location.pathname + window.location.search,
                      });
                      navigate(`/factory/stock-bale-list?${p}`);
                    }}
                    data-testid={`button-loaded-stock-detail-${group.articleCode}`}
                  >
                    {group.stockQty}
                  </button>
                ) : (
                  <span className="text-muted-foreground">0</span>
                ),
            },
          ]}
          rows={verification.loadedItems.map((group) => {
            const isPerKg = group.pricingMode === "per_kg";
            const pkgRate = group.pricePerKg || 0;
            const unitRate = calculateGroupRate(isPerKg, group, pkgRate);
            const displayTotal =
              isPerKg && group.totalPrice === 0 && pkgRate > 0 && group.totalWeight > 0
                ? pkgRate * group.totalWeight
                : group.totalPrice;
            return { group, unitRate, displayTotal };
          })}
          rowKey={(_group, i) => i}
          rowProps={({ group }) => ({ "data-testid": `row-loaded-${group.articleCode}` })}
          wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto max-sm:max-h-none max-sm:overflow-visible"
        />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="text-no-loaded">
          {t("factory-sales.noLoadedBales")}
        </p>
      )}
    </div>
  );
}

function calculateGroupRate(isPerKg: boolean, group: LoadedGroup, pkgRate: number) {
  return isPerKg
    ? group.totalPrice > 0 && group.totalWeight > 0
      ? group.totalPrice / group.totalWeight
      : pkgRate
    : parseFloat(group.pricePerBale || "0") ||
        (group.totalPrice > 0 && group.qty > 0 ? group.totalPrice / group.qty : 0);
}
