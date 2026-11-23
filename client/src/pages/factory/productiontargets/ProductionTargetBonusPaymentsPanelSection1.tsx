// Extracted from ./ProductionTargetBonusPaymentsPanelView.tsx
import { Banknote, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { localDateStr } from "../factoryProductionTargetsModel";
import { fmtAmount, type PaymentRow } from "./ProductionTargetBonusPaymentsPanelTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function ProductionTargetBonusPaymentsPanelSection1({
  isLoading,
  rows,
  selected,
  setSelected,
  setReviewOpen,
  setReverseRow,
  setReversalDate,
  setReversalReason,
}: {
  isLoading: boolean;
  rows: PaymentRow[];
  selected: number[];
  setSelected: Dispatch<SetStateAction<number[]>>;
  setReviewOpen: Dispatch<SetStateAction<boolean>>;
  setReverseRow: Dispatch<SetStateAction<PaymentRow | null>>;
  setReversalDate: Dispatch<SetStateAction<string>>;
  setReversalReason: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">Select</TableHead>
            <TableHead>Date / Worker</TableHead>
            <TableHead className="text-right">Approved</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Payment / Account</TableHead>
            <TableHead className="text-right">Correction</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center">
                Loading approved bonuses...
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                No reviewed bonuses in this date range.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => {
              const unpaid = row.decisionStatus === "approved" && !row.paymentStatus && Number(row.approvedAmount) > 0;
              return (
                <TableRow key={row.reviewId}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select payment for ${row.workerName} on ${row.date}`}
                      disabled={!unpaid}
                      checked={selected.includes(row.reviewId)}
                      onCheckedChange={(checked) =>
                        setSelected((previous) =>
                          checked
                            ? Array.from(new Set([...previous, row.reviewId]))
                            : previous.filter((id) => id !== row.reviewId)
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{row.workerName}</div>
                    <div className="text-xs text-muted-foreground">{row.date}</div>
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {fmtAmount(row.approvedAmount)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.paymentStatus === "POSTED" ? "default" : "secondary"}>
                      {row.paymentStatus === "POSTED"
                        ? "Paid"
                        : row.paymentStatus === "REVERSED"
                          ? "Reversed — locked"
                          : row.decisionStatus === "rejected"
                            ? "Rejected"
                            : "Unpaid"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.paymentDate ? (
                      <div>
                        {row.paymentDate} · {row.cashAccountName}
                      </div>
                    ) : (
                      "Not yet posted"
                    )}
                    {row.voucherId && <div>Voucher #{row.voucherId}</div>}
                  </TableCell>
                  <TableCell className="text-right">
                    {unpaid && (
                      <Button
                        type="button"
                        size="sm"
                        data-testid={`pay-daily-production-bonus-${row.reviewId}`}
                        onClick={() => {
                          setSelected([row.reviewId]);
                          setReviewOpen(true);
                        }}
                      >
                        <Banknote className="mr-1 h-3.5 w-3.5" /> Pay
                      </Button>
                    )}
                    {row.paymentStatus === "POSTED" && (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() => {
                          setReverseRow(row);
                          setReversalDate(localDateStr(new Date()));
                          setReversalReason("");
                        }}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reverse
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
