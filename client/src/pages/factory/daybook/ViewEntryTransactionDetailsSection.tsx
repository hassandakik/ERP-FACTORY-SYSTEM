// Extracted from ./ViewEntryModal.tsx
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/formatNumber";
import type { DaybookEntry } from "./types";
import { formatDaybookDescription, formatTxType } from "./daybookUtils";
import { formatUsd } from "@/lib/moneyDisplay";
import type { BaleMeta } from "@/pages/factory/daybook/types";
import { activationProps } from "@/lib/keyboardActivation";

export function ViewEntryTransactionDetailsSection({
  badgeVariant,
  badgeClass,
  entry,
  formatDisplayDate,
  sym,
  amt,
  isBaleRemoval,
  bales,
  hasBalesMeta,
  onClose,
  onNavigate,
}: {
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  badgeClass: string | undefined;
  entry: DaybookEntry;
  formatDisplayDate: (d: string) => string;
  sym: string;
  amt: number;
  isBaleRemoval: boolean;
  bales: BaleMeta[];
  hasBalesMeta: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>Transaction Details</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            {formatTxType(entry.txType)}
          </Badge>
        </div>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Description</p>
          <p className="text-sm font-medium">{formatDaybookDescription(entry)}</p>
        </div>
        <div className="rounded-md border px-4 py-3 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Amount</p>
            <p className="text-lg font-bold font-mono">
              {sym}
              {formatNumber(amt)}
            </p>
          </div>
          {entry.currencyCode !== "USD" && parseFloat(entry.fxRateToUsd) !== 1 && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">USD Equivalent</p>
              <p className="text-sm font-mono">{formatUsd(parseFloat(entry.amountUsd || "0"), 0, 2)}</p>
            </div>
          )}
        </div>
        {isBaleRemoval && bales.length === 0 && (
          <div className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            Bale details were not recorded for this entry (created before bale tracking was enabled).
          </div>
        )}
        {hasBalesMeta && bales.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
              {isBaleRemoval ? "Removed Bales" : "Bales"} ({bales.length})
            </p>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {bales.map((bale) => (
                <div
                  key={bale.ref}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover-elevate cursor-pointer"
                  {...activationProps(() => {
                    onClose();
                    onNavigate(`/factory/barcode-lookup?ref=${encodeURIComponent(bale.ref)}`);
                  })}
                  data-testid={`view-bale-row-${bale.ref}`}
                >
                  <div>
                    <span className="font-mono font-medium">{bale.ref}</span>
                    <span className="text-muted-foreground ml-2 text-xs">{bale.productName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">{parseFloat(bale.weightKg).toFixed(1)} kg</span>
                    <Badge variant={bale.status === "IN_STOCK" ? "secondary" : "outline"} className="text-xs">
                      {bale.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
