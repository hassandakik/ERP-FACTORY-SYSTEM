// Extracted from ./FxAgentEurStatement.tsx
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useFxAgentEurStatementModel } from "./useFxAgentEurStatementModel";

/** The mobile card's reverse action, offered only on live USD→EUR conversions the user may change. */
function MobileReverseButton(props: {
  op: { kind: string; deleted?: boolean; voucherId?: number | null };
  allowed: boolean;
  onReverse: () => void;
}) {
  if (!props.allowed || props.op.kind !== "USD_TO_EUR" || props.op.deleted || props.op.voucherId) return null;
  return (
    <Button size="sm" variant="outline" aria-label="Reverse conversion" onClick={props.onReverse}>
      <RotateCcw className="w-4 h-4" />
    </Button>
  );
}

type EurView = ReturnType<typeof useFxAgentEurStatementModel>;
export function MobileEurOperations({
  state,
  operations,
  format,
  opening,
}: {
  state: EurView;
  operations: NonNullable<EurView["data"]>["rows"];
  format: (amount: string) => string;
  opening: string;
}) {
  const { recordChanges, selectedIds, toggle, setReverseReason, setReverseId, hideBalances } = state;
  return (
    <div className="space-y-2 md:hidden" data-testid="fx-agent-eur-mobile-rows">
      <div className="rounded-lg border bg-muted/20 p-3 flex items-center justify-between text-sm">
        <span>Opening Balance</span>
        <span className="font-mono font-semibold">{format(opening)}</span>
      </div>
      {operations.map((op) => {
        const canDelete = recordChanges.allowed && op.kind === "EUR_SETTLEMENT" && !op.deleted && op.voucherId != null;
        return (
          <div key={op.id} className={"rounded-lg border p-3 space-y-2 text-sm " + (op.deleted ? "opacity-55" : "")}>
            <div className="flex items-start gap-2">
              {canDelete && (
                <Checkbox
                  checked={selectedIds.has(op.id)}
                  onCheckedChange={() => toggle(op.id)}
                  aria-label={"Select EUR payment " + op.id}
                />
              )}
              <div className="flex-1">
                <p className="text-xs text-muted-foreground">
                  {op.date} ·{" "}
                  {op.kind === "EUR_SETTLEMENT" ? "Payment" : op.kind === "USD_TO_EUR" ? "Conversion" : "Reversal"}
                </p>
                <p className="font-medium">{op.description}</p>
              </div>
              <MobileReverseButton
                op={op}
                allowed={recordChanges.allowed}
                onReverse={() => {
                  setReverseReason("");
                  setReverseId(op.id);
                }}
              />
            </div>
            {op.detail && <p className="text-xs text-muted-foreground">{op.detail}</p>}
            <p className="text-xs text-muted-foreground">
              USD/EUR {Number(op.rateUsdPerEur).toFixed(4)}
              {op.voucherId ? " · Voucher #" + op.voucherId : ""}
            </p>
            {op.deleted && <p className="text-xs font-semibold">Deleted · Excluded from balances</p>}
            {!hideBalances && (
              <div className="flex justify-between font-mono text-xs">
                <span>{Number(op.eurIn) > 0 ? "+ " + format(op.eurIn) : "− " + format(op.eurOut)}</span>
                <span className="font-semibold">{op.deleted ? "—" : format(op.balance)}</span>
              </div>
            )}
          </div>
        );
      })}
      {operations.length === 0 && (
        <p className="py-4 text-center text-sm text-muted-foreground">No EUR transactions in this period.</p>
      )}
    </div>
  );
}
