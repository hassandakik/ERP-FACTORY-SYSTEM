// One verified bale in Daily Scan's scanned list. Extracted from ./DailyScanContent.tsx.
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { StatusBadge } from "./getDailyScanPriority";
import type { useDailyScanState } from "./useDailyScanState";

type DailyScanState = ReturnType<typeof useDailyScanState>;

export function DailyScanScannedRow({
  bale: b,
  index: i,
  scanRow,
  removeScan,
  removePending,
}: {
  bale: DailyScanState["scanned"][number];
  index: number;
  scanRow: NonNullable<ReturnType<DailyScanState["scannedRefMap"]["get"]>>;
  removeScan: DailyScanState["removeScan"];
  removePending: boolean;
}) {
  return (
    <TableRow data-testid={`row-scanned-bale-${b.id}`}>
      <TableCell className="text-muted-foreground text-sm">{i + 1}</TableCell>
      <TableCell className="font-mono font-medium text-muted-foreground">{b.reference_number}</TableCell>
      <TableCell className="text-sm text-muted-foreground">{b.article_code ?? "—"}</TableCell>
      <TableCell className="text-sm text-muted-foreground">{b.product_name ?? "—"}</TableCell>
      <TableCell className="text-right font-mono text-sm text-muted-foreground">
        {b.weight_kg ? formatNumber(parseFloat(b.weight_kg)) : "—"}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">
        {b.date_bale_produced
          ? (() => {
              const [y, m, d] = b.date_bale_produced.split("-");
              return `${d}/${m}/${y}`;
            })()
          : "—"}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">{b.worker_name ?? "—"}</TableCell>
      <TableCell>
        <StatusBadge status={b.status} isInLoadingOrder={b.is_in_loading_order} isDeleted={b.is_deleted} />
      </TableCell>
      <TableCell className="text-right text-sm text-muted-foreground">
        {new Date(scanRow.scanned_at).toLocaleTimeString("en-GB")}
      </TableCell>
      <TableCell>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove scan ${b.reference_number}`}
          onClick={() => removeScan(scanRow.id)}
          disabled={removePending}
          data-testid={`button-remove-scan-${scanRow.id}`}
        >
          <X className="h-4 w-4 text-muted-foreground" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
