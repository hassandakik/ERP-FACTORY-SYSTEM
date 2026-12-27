import type { ClientErrorLike } from "@/lib/clientError";
import { confirmAction } from "@/components/ConfirmHost";
// Extracted from ./AccountingOpenItems.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { OpenItem, Allocation, PartyView } from "@/pages/accounting-open-items/accountingOpenItemsTypes";
import type { Dispatch, SetStateAction } from "react";
import type { useAccountingOpenItemsData } from "./useAccountingOpenItemsData";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingOpenItemsCatalog } from "@/i18n/catalog/accounting-open-items";

import { type UseMutationResult } from "@tanstack/react-query";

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
  const { t, tNode } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {tNode("accounting-open-items.originalPartyOpeningBalance", {
          amount: party.openingBalance.amount,
          value: party.openingBalance.side ? " (" + party.openingBalance.side + ")" : "",
        })}
      </p>
      <PartyCurrencyTotals party={party} />
      <Card>
        <CardHeader>
          <CardTitle>{t("accounting-open-items.postedDocumentsAndMatching")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <MobileCardsTable className="w-full text-sm">
              <thead>
                <tr className="border-b text-start">
                  <th className="p-2">{t("accounting-open-items.voucher")}</th>
                  <th className="p-2">{t("accounting-open-items.date")}</th>
                  <th className="p-2">{t("accounting-open-items.type")}</th>
                  <th className="p-2 text-end">{t("accounting-open-items.original")}</th>
                  <th className="p-2 text-end">{t("accounting-open-items.matched")}</th>
                  <th className="p-2 text-end">{t("accounting-open-items.remaining")}</th>
                  <th className="p-2">{t("accounting-open-items.actionLinks")}</th>
                </tr>
              </thead>
              <tbody>
                {party.items.map((item) => (
                  <tr key={item.entryId} className="border-b align-top">
                    <td className="p-2">
                      <a className="underline" href={voucherHref(item.voucherId)}>
                        {item.voucherNumber}
                      </a>
                      <div className="text-xs text-muted-foreground">
                        {tNode("accounting-open-items.entry", { entryId: item.entryId })}
                      </div>
                    </td>
                    <td className="p-2">
                      {item.businessDate}
                      {item.dueDate && (
                        <div className="text-xs text-muted-foreground">
                          {tNode("accounting-open-items.due", { dueDate: item.dueDate })}
                        </div>
                      )}
                      {item.overdueDays !== null && item.overdueDays > 0 && (
                        <div className="text-xs text-destructive">
                          {tNode("accounting-open-items.daysOverdue", { overdueDays: item.overdueDays })}
                        </div>
                      )}
                    </td>
                    <td className="p-2">
                      {item.side} · {item.voucherType}
                    </td>
                    <td className="p-2 text-end tabular-nums">
                      {item.originalAmount} {item.currency}
                      {!item.currencyVerified && (
                        <div className="text-xs text-destructive">
                          {t("accounting-open-items.currencyUnverifiedUsdBase")}
                        </div>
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
                        {tNode("accounting-open-items.select", {
                          value:
                            item.side === "charge"
                              ? t("accounting-open-items.charge")
                              : t("accounting-open-items.payment"),
                        })}
                      </Button>
                      {item.allocations.map((link) => (
                        <div key={link.matchId} className="mt-1 text-xs text-muted-foreground">
                          {tNode("accounting-open-items.matchEntry", {
                            matchId: link.matchId,
                            otherEntryId: link.otherEntryId,
                            amount: link.amount,
                          })}
                          <UnmatchButton asOfDate={asOfDate} unmatch={unmatch} link={link} item={item} />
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
          <CardTitle>{t("accounting-open-items.matchAPostedPayment")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label>{t("accounting-open-items.chargeEntryId")}</Label>
            <NumericInput value={chargeId} onChange={(e) => setChargeId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>{t("accounting-open-items.paymentCreditEntryId")}</Label>
            <NumericInput value={settlementId} onChange={(e) => setSettlementId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>{t("accounting-open-items.amountInOriginalCurrency")}</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>{t("accounting-open-items.matchingNoteOptional")}</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              disabled={!chargeId || !settlementId || !amount || apply.isPending || !!asOfDate}
              onClick={() => apply.mutate()}
            >
              {t("accounting-open-items.matchItems")}
            </Button>
          </div>
          {asOfDate && (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              {t("accounting-open-items.historicalViewIsRead")}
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

function UnmatchButton({
  asOfDate,
  unmatch,
  link,
  item,
}: {
  asOfDate: string;
  unmatch: UseMutationResult<unknown, ClientErrorLike, number, unknown>;
  link: Allocation;
  item: OpenItem;
}) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={!!asOfDate || unmatch.isPending}
      onClick={() =>
        void confirmAction({
          title: t("accounting-open-items.unmatchAllocatedEntries"),
          description: t("accounting-open-items.removeThisAllocationAnd"),
          confirmText: t("accounting-open-items.unmatch"),
          tone: "destructive",
          details: [
            { label: t("accounting-open-items.match"), value: link.matchId },
            {
              label: t("accounting-open-items.entries"),
              value: item.entryId + " / " + link.otherEntryId,
            },
            { label: t("accounting-open-items.amount"), value: String(link.amount) },
          ],
        }).then((ok) => {
          if (ok) unmatch.mutate(link.matchId);
        })
      }
    >
      {t("accounting-open-items.unmatch")}
    </Button>
  );
}

function PartyCurrencyTotals({ party }: { party: MatchingPanelProps["party"] }) {
  const { tNode } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Object.entries(party.currencies).flatMap(([currency, totals]) => [
        <Card key={currency + "-outstanding"}>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">
              {tNode("accounting-open-items.unpaidCharges", { currency })}
            </p>
            <p className="text-xl font-semibold tabular-nums">{totals.outstanding}</p>
          </CardContent>
        </Card>,
        <Card key={currency + "-unapplied"}>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">
              {tNode("accounting-open-items.unappliedPaymentsCredits", { currency })}
            </p>
            <p className="text-xl font-semibold tabular-nums">{totals.unapplied}</p>
          </CardContent>
        </Card>,
      ])}
    </div>
  );
}
