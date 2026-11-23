import { Banknote, LogIn, LogOut, Plus, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { money } from "./retailPosTypes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRetailShiftPanelPart1, type RetailShift } from "./useRetailShiftPanelPart1";
export type { RetailShift } from "./useRetailShiftPanelPart1";

export function RetailShiftPanel({
  locationId,
  cashAccountId,
  onShiftChange,
}: {
  locationId: number | null;
  cashAccountId?: number | null;
  onShiftChange: (shift: RetailShift | null) => void;
}) {
  const step1Result = useRetailShiftPanelPart1(locationId, cashAccountId, onShiftChange);
  const {
    closingCash,
    setClosingCash,
    movementAmount,
    setMovementAmount,
    movementReason,
    setMovementReason,
    movementReasonCode,
    setMovementReasonCode,
    reasonsQuery,
    shift,
    ledgerBalanceQuery,
    historyQuery,
    summaryQuery,
    openMutation,
    movementMutation,
    closeMutation,
  } = step1Result;

  if (!locationId) return null;

  const summary = summaryQuery.data;
  return (
    <Card data-testid="retail-shift-panel">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Banknote className="h-4 w-4" /> Cashier shift
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!shift ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm" data-testid="retail-shift-ledger-balance">
              <div className="text-xs text-muted-foreground">Cash ledger balance</div>
              {ledgerBalanceQuery.isError ? (
                <span className="text-destructive">Could not load cash ledger balance</span>
              ) : ledgerBalanceQuery.data ? (
                <>
                  <strong>{money(Number(ledgerBalanceQuery.data.balance))}</strong>
                  <span className="ml-2 text-xs text-muted-foreground">{ledgerBalanceQuery.data.accountName}</span>
                </>
              ) : (
                <span className="text-muted-foreground">Loading ledger balance...</span>
              )}
            </div>
            <Button
              onClick={() => openMutation.mutate()}
              disabled={openMutation.isPending || !ledgerBalanceQuery.data || ledgerBalanceQuery.isFetching}
            >
              <LogIn className="mr-2 h-4 w-4" /> Open shift
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
              <div>
                <div className="text-xs text-muted-foreground">At shift opening (ledger)</div>
                <strong>{money(Number(shift.openingCash))}</strong>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cash sales</div>
                <strong>{money(summary?.cashSales ?? 0)}</strong>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cash refunds</div>
                <strong>{money(summary?.cashRefunds ?? 0)}</strong>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Expected cash</div>
                <strong>{money(summary?.expectedCash ?? Number(shift.openingCash))}</strong>
              </div>
            </div>

            <div className="text-xs text-muted-foreground" data-testid="retail-shift-current-ledger-balance">
              Current cash ledger balance:{" "}
              {ledgerBalanceQuery.data
                ? money(Number(ledgerBalanceQuery.data.balance))
                : ledgerBalanceQuery.isError
                  ? "Unavailable"
                  : "Loading..."}
              {ledgerBalanceQuery.data ? ` · ${ledgerBalanceQuery.data.accountName}` : ""}
            </div>

            {summary?.paymentMethods ? (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {Object.entries(summary.paymentMethods).map(([method, amount]) => (
                  <span key={method} className="rounded-full border bg-muted/30 px-2 py-1">
                    {method}: {money(amount)}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid gap-2 md:grid-cols-[120px_180px_1fr_auto_auto]">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={movementAmount}
                placeholder="Amount"
                onChange={(event) => setMovementAmount(Number(event.target.value))}
              />
              <Select
                value={movementReasonCode || "__none__"}
                onValueChange={(v) => setMovementReasonCode(v === "__none__" ? "" : v)}
              >
                <SelectTrigger aria-label="Cash movement reason" className="h-10 text-sm">
                  <SelectValue placeholder="Reason…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Reason…</SelectItem>
                  {(reasonsQuery.data?.reasons ?? []).map((reason) => (
                    <SelectItem key={reason.reasonCode} value={reason.reasonCode} disabled={reason.source === "none"}>
                      {reason.label ?? reason.reasonCode}
                      {reason.source === "none" ? " (no account mapped)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={movementReason}
                placeholder="Cash in/out reason"
                onChange={(event) => setMovementReason(event.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={movementMutation.isPending}
                onClick={() => movementMutation.mutate("cash_in")}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Cash In
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={movementMutation.isPending}
                onClick={() => movementMutation.mutate("cash_out")}
              >
                <Minus className="mr-1 h-3.5 w-3.5" /> Cash Out
              </Button>
            </div>

            <div className="grid gap-2 border-t pt-3 sm:grid-cols-[1fr_auto]">
              <div>
                <Label htmlFor="retail-closing-cash">Actual closing cash</Label>
                <Input
                  id="retail-closing-cash"
                  type="number"
                  min="0"
                  step="0.01"
                  value={closingCash}
                  onChange={(event) => setClosingCash(Number(event.target.value))}
                />
              </div>
              <div className="flex items-end">
                <Button variant="outline" onClick={() => closeMutation.mutate()} disabled={closeMutation.isPending}>
                  <LogOut className="mr-2 h-4 w-4" /> Close shift
                </Button>
              </div>
            </div>
          </>
        )}

        {(historyQuery.data ?? []).filter((entry) => entry.status === "closed").length > 0 ? (
          <div className="border-t pt-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Recent shifts
            </div>
            <div className="space-y-1.5">
              {(historyQuery.data ?? [])
                .filter((entry) => entry.status === "closed")
                .slice(0, 5)
                .map((entry) => (
                  <div key={entry.id} className="grid grid-cols-[1fr_auto_auto] gap-2 text-xs">
                    <span>
                      #{entry.id} · {new Date(entry.openedAt).toLocaleDateString()}
                    </span>
                    <span>Expected {money(Number(entry.expectedCash ?? 0))}</span>
                    <span className={Math.abs(Number(entry.variance ?? 0)) > 0.005 ? "text-destructive" : ""}>
                      Var {money(Number(entry.variance ?? 0))}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
