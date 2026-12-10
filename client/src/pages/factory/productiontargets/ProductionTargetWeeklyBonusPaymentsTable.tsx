// Extracted from ./useProductionTargetWeeklyBonusPaymentsPanelState.tsx
import { Banknote, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { localDateStr } from "../factoryProductionTargetsModel";
import type { WeeklyBonusPaymentExportRow } from "./weeklyBonusPaymentsExcel";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export type WeeklyRow = WeeklyBonusPaymentExportRow & {
  paymentStatus: "POSTED" | "REVERSED" | null;
  paymentId: number | string | null;
  cashAccountId: number | null;
};

export const usd = (v: string | number) => Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function ProductionTargetWeeklyBonusPaymentsTable({
  isLoading,
  rows,
  selected,
  setSelected,
  recordChanges,
  setConfirmOpen,
  setReverseRow,
  setReversalDate,
  setReason,
}: {
  isLoading: boolean;
  rows: WeeklyRow[];
  selected: number[];
  setSelected: Dispatch<SetStateAction<number[]>>;
  recordChanges: ExistingRecordChangeAccess;
  setConfirmOpen: Dispatch<SetStateAction<boolean>>;
  setReverseRow: Dispatch<SetStateAction<WeeklyRow | null>>;
  setReversalDate: Dispatch<SetStateAction<string>>;
  setReason: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <MobileCardsTable className="w-full text-sm">
        <thead className="bg-muted/40 text-left">
          <tr>
            <th className="px-3 py-2">Select</th>
            <th className="px-3 py-2">Worker / Week</th>
            <th className="px-3 py-2 text-right">Target / Credited</th>
            <th className="px-3 py-2 text-right">Approved USD</th>
            <th className="px-3 py-2">Review / Payment</th>
            <th className="px-3 py-2">Account / Voucher</th>
            <th className="px-3 py-2 text-right">Correction</th>
          </tr>
        </thead>
        <tbody>
          {isLoading && (
            <tr>
              <td colSpan={7} className="px-3 py-5 text-center">
                <Loader2 className="inline h-4 w-4 animate-spin" /> Loading weekly approvals…
              </td>
            </tr>
          )}
          {!isLoading && !rows.length && (
            <tr>
              <td colSpan={7} className="px-3 py-5 text-center text-muted-foreground">
                No reviewed weekly bonuses in this date range.
              </td>
            </tr>
          )}
          {rows.map((r) => {
            const unpaid = r.decisionStatus === "approved" && !r.paymentStatus && Number(r.approvedAmount) > 0;
            return (
              <tr key={String(r.reviewId)} className="border-t align-top">
                <td className="px-3 py-2">
                  <Checkbox
                    disabled={!unpaid}
                    checked={selected.includes(Number(r.reviewId))}
                    aria-label={"Select weekly payment for " + r.workerName}
                    onCheckedChange={(checked) =>
                      setSelected((prior) =>
                        checked
                          ? [...new Set([...prior, Number(r.reviewId)])]
                          : prior.filter((id) => id !== Number(r.reviewId))
                      )
                    }
                  />
                </td>
                <td className="px-3 py-2">
                  <p className="font-medium">{r.workerName}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.weekStart} – {r.weekEnd}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {(r.snapshot?.categories ?? []).map((c) => c.categoryLabel + " " + c.creditedBales).join(" · ")}
                  </p>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.targetBales} / {r.creditedBales}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{usd(r.approvedAmount)}</td>
                <td className="px-3 py-2">
                  <Badge variant={r.paymentStatus === "POSTED" ? "default" : "secondary"}>
                    {r.paymentStatus === "POSTED"
                      ? "Paid"
                      : r.paymentStatus === "REVERSED"
                        ? "Reversed · locked"
                        : r.decisionStatus === "rejected"
                          ? "Rejected"
                          : "Approved · unpaid"}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {r.paymentDate ? r.paymentDate + " · " + (r.cashAccountName ?? "") : "Not posted"}
                  {r.voucherId && <p>Voucher #{r.voucherId}</p>}
                </td>
                <td className="px-3 py-2 text-right">
                  {recordChanges.allowed && unpaid && (
                    <Button
                      type="button"
                      size="sm"
                      data-testid={"pay-weekly-production-bonus-" + r.reviewId}
                      onClick={() => {
                        setSelected([Number(r.reviewId)]);
                        setConfirmOpen(true);
                      }}
                    >
                      <Banknote className="mr-1 h-3.5 w-3.5" /> Pay
                    </Button>
                  )}
                  {recordChanges.allowed && r.paymentStatus === "POSTED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReverseRow(r);
                        setReversalDate(localDateStr(new Date()));
                        setReason("");
                      }}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reverse
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
