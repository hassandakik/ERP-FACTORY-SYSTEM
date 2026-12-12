// Extracted from ./UnifiedRentalAccounting.tsx
import { Button } from "@/components/ui/button";
import { name } from "./useUnifiedRentalAccountingState";
import type { Expense } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";
import type { useUnifiedRentalAccountingData } from "./useUnifiedRentalAccountingData";

export function UnifiedRentalExpenseRow({
  e,
  voucherLink,
  voidReason,
  voidLink,
  asOf,
}: {
  e: Expense;
  voucherLink: (n: number) => string;
  voidReason: string;
  voidLink: ReturnType<typeof useUnifiedRentalAccountingData>["voidLink"];
  asOf: string;
}) {
  return (
    <div className="border-b py-2 flex flex-wrap items-center gap-3 text-sm">
      <span>{name(e.category)}</span>
      <a href={voucherLink(e.voucherId)} className="underline">
        {e.voucherNumber || "#" + e.voucherId}
      </a>
      <span className="tabular-nums">{e.amountUsd} USD</span>
      {e.sourceStatus !== "active" && (
        <span className="text-destructive text-xs">
          Source voucher {e.sourceStatus} — excluded from current expense total
        </span>
      )}
      {e.note && <span className="text-muted-foreground">{e.note}</span>}
      <Button
        size="sm"
        variant="outline"
        disabled={!voidReason.trim() || voidLink.isPending || !!asOf}
        onClick={() => voidLink.mutate(e.id)}
      >
        Remove link
      </Button>
    </div>
  );
}
