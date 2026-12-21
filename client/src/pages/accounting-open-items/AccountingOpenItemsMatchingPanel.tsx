import { confirmAction } from "@/components/ConfirmHost";
// Extracted from ./AccountingOpenItems.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { PartyView } from "@/pages/accounting-open-items/accountingOpenItemsTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useAccountingOpenItemsData } from "./useAccountingOpenItemsData";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function AccountingOpenItemsMatchingPanel({
  party,
  voucherHref,
  setChargeId,
  setSettlementId,
  unmatch,
  chargeId,
  settlementId,
  amount,
  setAmount,
  reason,
  setReason,
  apply,
  asOfDate,
}: MatchingPanelProps) {
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Original party opening balance: {party.openingBalance.amount}
        {party.openingBalance.side ? " (" + party.openingBalance.side + ")" : ""}. Opening balances are displayed
        separately and are not automatically converted into invoices or included in the matching totals.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(party.currencies).flatMap(([currency, totals]) => [
          <Card key={currency + "-outstanding"}>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Unpaid charges · {currency}</p>
              <p className="text-xl font-semibold tabular-nums">{totals.outstanding}</p>
            </CardContent>
          </Card>,
          <Card key={currency + "-unapplied"}>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Unapplied payments/credits · {currency}</p>
              <p className="text-xl font-semibold tabular-nums">{totals.unapplied}</p>
            </CardContent>
          </Card>,
        ])}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Posted documents and matching history</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <thead>
                <tr className="border-b text-start">
                  <th className="p-2">Voucher</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Type</th>
                  <th className="p-2 text-end">Original</th>
                  <th className="p-2 text-end">Matched</th>
                  <th className="p-2 text-end">Remaining</th>
                  <th className="p-2">Action / links</th>
                </tr>
              </thead>
              <tbody>
                {party.items.map((item) => (
                  <tr key={item.entryId} className="border-b align-top">
                    <td className="p-2">
                      <a className="underline" href={voucherHref(item.voucherId)}>
                        {item.voucherNumber}
                      </a>
                      <div className="text-xs text-muted-foreground">Entry {item.entryId}</div>
                    </td>
                    <td className="p-2">
                      {item.businessDate}
                      {item.dueDate && <div className="text-xs text-muted-foreground">Due {item.dueDate}</div>}
                      {item.overdueDays !== null && item.overdueDays > 0 && (
                        <div className="text-xs text-destructive">{item.overdueDays} days overdue</div>
                      )}
                    </td>
                    <td className="p-2">
                      {item.side} · {item.voucherType}
                    </td>
                    <td className="p-2 text-end tabular-nums">
                      {item.originalAmount} {item.currency}
                      {!item.currencyVerified && (
                        <div className="text-xs text-destructive">Currency unverified — USD base displayed</div>
                      )}
                    </td>
                    <td className="p-2 text-end tabular-nums">{item.matchedAmount}</td>
                    <td className="p-2 text-end tabular-nums">
                      {item.outstandingAmount} <div className="text-xs">{item.status}</div>
                    </td>
                    <td className="p-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          item.side === "charge"
                            ? setChargeId(String(item.entryId))
                            : setSettlementId(String(item.entryId))
                        }
                      >
                        Select {item.side === "charge" ? "charge" : "payment"}
                      </Button>
                      {item.allocations.map((link) => (
                        <div key={link.matchId} className="mt-1 text-xs text-muted-foreground">
                          Match #{link.matchId}: entry {link.otherEntryId} · {link.amount}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!!asOfDate || unmatch.isPending}
                            onClick={() =>
                              void confirmAction({
                                title: "Unmatch allocated entries?",
                                description: "Remove this allocation and keep both original entries.",
                                confirmText: "Unmatch",
                                tone: "destructive",
                                details: [
                                  { label: "Match", value: link.matchId },
                                  { label: "Entries", value: item.entryId + " / " + link.otherEntryId },
                                  { label: "Amount", value: String(link.amount) },
                                ],
                              }).then((ok) => {
                                if (ok) unmatch.mutate(link.matchId);
                              })
                            }
                          >
                            Unmatch
                          </Button>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Match a posted payment or credit</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label>Charge entry ID</Label>
            <NumericInput value={chargeId} onChange={(e) => setChargeId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Payment / credit entry ID</Label>
            <NumericInput value={settlementId} onChange={(e) => setSettlementId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Amount in original currency</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Matching note (optional)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              disabled={!chargeId || !settlementId || !amount || apply.isPending || !!asOfDate}
              onClick={() => apply.mutate()}
            >
              Match items
            </Button>
          </div>
          {asOfDate && (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              Historical view is read-only. Clear the as-of date to match current items.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

type MatchingPanelProps = {
  party: PartyView;
  voucherHref: (id: number) => string;
  setChargeId: Dispatch<SetStateAction<string>>;
  setSettlementId: Dispatch<SetStateAction<string>>;
  unmatch: ReturnType<typeof useAccountingOpenItemsData>["unmatch"];
  chargeId: string;
  settlementId: string;
  amount: string;
  setAmount: Dispatch<SetStateAction<string>>;
  reason: string;
  setReason: Dispatch<SetStateAction<string>>;
  apply: ReturnType<typeof useAccountingOpenItemsData>["apply"];
  asOfDate: string;
};
