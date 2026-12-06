/**
 * One article group of a container loading: its header and, in the detailed
 * view, the group's bales newest first. Memoised so typing in the scan field
 * (which re-renders the page on every character) does not re-render every
 * loaded bale; a 40ft container holds several hundred.
 */
import { memo, useMemo } from "react";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { formatNumber } from "../customerLoadingFormat";
import type { BaleGroup } from "./loadedBales";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";

export interface BaleScanAudit {
  id: number;
  scannedBy: string | null;
  scannedAt: string | null;
}

export function formatScanDateTime(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const dateText = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timeText = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${dateText} • ${timeText}`;
}

interface BaleGroupCardProps {
  group: BaleGroup;
  detailed: boolean;
  scanAuditByBaleId: Map<number, BaleScanAudit>;
  canChange: boolean;
  removePending: boolean;
  tr: FactoryContainerLoadingScanModel["tr"];
  onToggle: (articleCode: string) => void;
  onRemove: (bale: { id: number; baleReference: string }) => void;
}

export const BaleGroupCard = memo(function BaleGroupCard({
  group,
  detailed,
  scanAuditByBaleId,
  canChange,
  removePending,
  tr,
  onToggle,
  onRemove,
}: BaleGroupCardProps) {
  const newestFirst = useMemo(() => [...group.bales].sort((a, b) => b.id - a.id), [group.bales]);
  return (
    <div
      className="overflow-hidden rounded-xl border border-blue-100/80 bg-white/75 shadow-sm dark:border-blue-500/15 dark:bg-[hsl(var(--factory-hue)_56%_13%)]/80"
      data-testid={`group-article-${group.articleCode}`}
    >
      <button
        type="button"
        className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
        onClick={() => onToggle(group.articleCode)}
        data-testid={`button-toggle-group-${group.articleCode}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Badge
            variant="outline"
            className="shrink-0 rounded-md border-blue-200 bg-blue-50 font-mono text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-sky-300"
            data-testid={`badge-article-${group.articleCode}`}
          >
            {group.articleCode}
          </Badge>
          <span className="min-w-0 truncate text-sm font-medium">{group.baleName}</span>
        </div>

        <div className="flex items-center gap-3 text-xs text-muted-foreground sm:text-sm">
          <span>
            <span className="font-mono font-semibold text-foreground">{group.bales.length}</span> {tr("qty")}
          </span>
          <span className="h-4 w-px bg-border" />
          <span className="font-mono">
            {formatNumber(group.totalWeight, 2)} {tr("kgUnit")}
          </span>
        </div>
      </button>

      {detailed && (
        <div className="border-t bg-muted/5">
          <Table>
            <TableBody>
              {newestFirst.map((bale) => {
                const scanAudit = scanAuditByBaleId.get(bale.id);
                const scannedAtText = formatScanDateTime(scanAudit?.scannedAt ?? null);

                return (
                  <TableRow
                    key={bale.id}
                    className="border-border/60 hover:bg-muted/30"
                    data-testid={`row-bale-${bale.id}`}
                  >
                    <TableCell className="py-2.5" data-testid={`text-bale-ref-${bale.id}`}>
                      <div className="font-mono text-sm font-medium">{bale.baleReference}</div>
                      {bale.baleName && <div className="mt-0.5 text-xs text-muted-foreground">{bale.baleName}</div>}
                      {scanAudit && (scanAudit.scannedBy || scannedAtText) && (
                        <div
                          className="mt-0.5 text-[11px] text-muted-foreground/80"
                          data-testid={`text-bale-scan-audit-${bale.id}`}
                        >
                          {scanAudit.scannedBy ? tr("scannedBy", { name: scanAudit.scannedBy }) : tr("scanned")}
                          {scannedAtText ? ` • ${scannedAtText}` : ""}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-mono text-sm text-muted-foreground">
                      {formatNumber(parseFloat(bale.weight || "0"), 2)} {tr("kgUnit")}
                    </TableCell>
                    <TableCell className="w-[44px] py-2.5">
                      {canChange && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => onRemove({ id: bale.id, baleReference: bale.baleReference })}
                          disabled={removePending}
                          data-testid={`button-remove-bale-${bale.id}`}
                          title={tr("returnBaleToStock")}
                          aria-label={tr("returnNamedBaleToStock", { reference: bale.baleReference })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
});
