// Scan table for GroundScan. Memoized so typing in the scan input, which
// re-renders the page on every keystroke, does not re-render the bale rows.
import { memo } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/formatNumber";
import type { ScannedBale } from "../types";
import { StatusBadge } from "./StatusBadge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function formatProducedDate(value: string | null) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

interface GroundScanTableProps {
  scannedBales: ScannedBale[];
  onRemove: (refCode: string) => void;
  removeDisabled: boolean;
}

export const GroundScanTable = memo(function GroundScanTable({
  scannedBales,
  onRemove,
  removeDisabled,
}: GroundScanTableProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <DataTable
      className="ground-scan-table"
      wrapperClassName="ground-scan-table-shell rounded-md"
      emptyMessage=""
      rows={scannedBales}
      rowKey={(bale) => bale.refCode}
      rowProps={(bale) => ({ "data-testid": `row-ground-scan-${bale.refCode}` })}
      columns={[
        {
          id: "position",
          header: "#",
          phone: "hidden",
          headerClassName: "w-8",
          className: "text-muted-foreground text-xs",
          cell: (_bale, idx) => scannedBales.length - idx,
        },
        {
          id: "ref",
          header: t("factory-stock.refCode"),
          phone: "title",
          className: "font-mono text-sm",
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-ref-${bale.refCode}` }),
          cell: (bale) => bale.refCode,
        },
        {
          id: "article",
          header: t("factory-stock.articleCode"),
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-article-${bale.refCode}` }),
          cell: (bale) =>
            bale.articleCode ? (
              <Badge variant="outline">{bale.articleCode}</Badge>
            ) : (
              <span className="text-muted-foreground text-xs">—</span>
            ),
        },
        {
          id: "product",
          header: t("factory-stock.productName"),
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-product-${bale.refCode}` }),
          cell: (bale) => bale.productName,
        },
        {
          id: "weight",
          header: t("factory-stock.weightKg"),
          numeric: true,
          className: "font-mono",
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-weight-${bale.refCode}` }),
          cell: (bale) => formatNumber(bale.weightKg, 2),
        },
        {
          id: "status",
          header: t("factory-stock.status"),
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-status-${bale.refCode}` }),
          cell: (bale) => <StatusBadge status={bale.status} isInLoadingOrder={bale.isInLoadingOrder} />,
        },
        {
          id: "produced",
          header: t("factory-stock.dateProduced"),
          className: "text-sm text-muted-foreground",
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-date-produced-${bale.refCode}` }),
          cell: (bale) => formatProducedDate(bale.dateBaleProduced),
        },
        {
          id: "worker",
          header: t("factory-stock.worker"),
          className: "text-sm text-muted-foreground",
          cellProps: (bale) => ({ "data-testid": `text-ground-scan-worker-${bale.refCode}` }),
          cell: (bale) => bale.workerName ?? <span className="text-muted-foreground">—</span>,
        },
        {
          id: "remove",
          header: "",
          label: t("factory-stock.actions"),
          phone: "actions",
          headerClassName: "w-8",
          cell: (bale) => (
            <Button
              size="icon"
              variant="ghost"
              className="ground-scan-remove"
              aria-label={t("factory-stock.removeScan", { refCode: String(bale.refCode) })}
              onClick={() => onRemove(bale.refCode)}
              disabled={removeDisabled}
              data-testid={`button-ground-scan-remove-${bale.refCode}`}
            >
              <X className="h-4 w-4" />
            </Button>
          ),
        },
      ]}
    />
  );
});
