// Scan rows for GroundScan. Memoized so typing in the scan input, which
// re-renders the page on every keystroke, does not re-render every bale row.
import { memo } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { ActionsTableHead } from "../../ActionsTableHead";
import type { ScannedBale } from "../types";
import { StatusBadge } from "./StatusBadge";

function formatProducedDate(value: string | null) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

function GroundScanRow({
  bale,
  position,
  onRemove,
  removeDisabled,
}: {
  bale: ScannedBale;
  position: number;
  onRemove: (refCode: string) => void;
  removeDisabled: boolean;
}) {
  return (
    <TableRow data-testid={`row-ground-scan-${bale.refCode}`}>
      <TableCell className="text-muted-foreground text-xs">{position}</TableCell>
      <TableCell className="font-mono text-sm" data-testid={`text-ground-scan-ref-${bale.refCode}`}>
        {bale.refCode}
      </TableCell>
      <TableCell data-testid={`text-ground-scan-article-${bale.refCode}`}>
        {bale.articleCode ? (
          <Badge variant="outline">{bale.articleCode}</Badge>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        )}
      </TableCell>
      <TableCell data-testid={`text-ground-scan-product-${bale.refCode}`}>{bale.productName}</TableCell>
      <TableCell className="text-right font-mono" data-testid={`text-ground-scan-weight-${bale.refCode}`}>
        {formatNumber(bale.weightKg, 2)}
      </TableCell>
      <TableCell data-testid={`text-ground-scan-status-${bale.refCode}`}>
        <StatusBadge status={bale.status} isInLoadingOrder={bale.isInLoadingOrder} />
      </TableCell>
      <TableCell
        className="text-sm text-muted-foreground"
        data-testid={`text-ground-scan-date-produced-${bale.refCode}`}
      >
        {formatProducedDate(bale.dateBaleProduced)}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground" data-testid={`text-ground-scan-worker-${bale.refCode}`}>
        {bale.workerName ?? <span className="text-muted-foreground">—</span>}
      </TableCell>
      <TableCell>
        <Button
          size="icon"
          variant="ghost"
          className="ground-scan-remove"
          aria-label={`Remove scan ${bale.refCode}`}
          onClick={() => onRemove(bale.refCode)}
          disabled={removeDisabled}
          data-testid={`button-ground-scan-remove-${bale.refCode}`}
        >
          <X className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

export const GroundScanTable = memo(function GroundScanTable({
  scannedBales,
  onRemove,
  removeDisabled,
}: {
  scannedBales: ScannedBale[];
  onRemove: (refCode: string) => void;
  removeDisabled: boolean;
}) {
  return (
    <div className="ground-scan-table-shell rounded-md border overflow-x-auto">
      <Table mobileLayout="cards" className="ground-scan-table">
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">#</TableHead>
            <TableHead>Ref Code</TableHead>
            <TableHead>Article Code</TableHead>
            <TableHead>Product Name</TableHead>
            <TableHead className="text-right">Weight (kg)</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Date Produced</TableHead>
            <TableHead>Worker</TableHead>
            <ActionsTableHead className="w-8" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {scannedBales.map((bale, idx) => (
            <GroundScanRow
              key={bale.refCode}
              bale={bale}
              position={scannedBales.length - idx}
              onRemove={onRemove}
              removeDisabled={removeDisabled}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
});
