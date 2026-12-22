import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type { CashAccount, Contract } from "../types";
import { fmtMoneyCurrency } from "../utils";
import { useApiBase } from "../shared";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { API } from "@/lib/api/endpoints";

export function EndContractForm({
  contract,
  cashAccounts,
  testIdPrefix,
  onClose,
  unitId,
}: {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  onClose: () => void;
  unitId: number;
}) {
  const apiBase = useApiBase();
  const { toast } = useToast();
  const tenantPays = apiBase.includes("/erp/") || apiBase.includes("/factory/");

  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");

  const totalGuarantee = parseFloat(contract.guaranteeAmount || "0");
  const usedAmount = parseFloat(contract.guaranteePostedAmount || "0");
  const remainingGuarantee = Math.max(0, totalGuarantee - usedAmount);
  const hasRemainingGuarantee = remainingGuarantee > 0.005;

  const [refundGuarantee, setRefundGuarantee] = useState(false);
  const [refundAmount, setRefundAmount] = useState(remainingGuarantee.toFixed(2));
  const [refundAccountId, setRefundAccountId] = useState("");
  const defaultCashboxId =
    apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
  useEffect(() => {
    if (defaultCashboxId) setRefundAccountId((old) => old || String(defaultCashboxId));
  }, [defaultCashboxId]);
  const [refundNotes, setRefundNotes] = useState("");

  const invalidRefund = refundGuarantee && !validRefund(refundAmount, remainingGuarantee);
  const end = useEnd({
    apiBase,
    contract,
    endDate,
    notes,
    refundGuarantee,
    hasRemainingGuarantee,
    refundAmount,
    refundAccountId,
    refundNotes,
    toast,
    unitId,
    onClose,
  });

  const renderAccountSearchSelect = () => <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border/40">
              <div>
                <Label htmlFor={`refund-amount-${contract.id}`}>Refund amount</Label>
                <NumericInput
                  step="0.01"
                  id={`refund-amount-${contract.id}`}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  data-testid={`input-${testIdPrefix}-refund-amount`}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>{tenantPays ? "Cash account (received back into)" : "Cash account (paid out from)"}</Label>
                <AccountSearchSelect
                  accounts={cashAccounts}
                  value={refundAccountId}
                  onChange={setRefundAccountId}
                  placeholder="Select account…"
                  testId={`select-${testIdPrefix}-refund-account`}
                />
                {refundGuarantee && !refundAccountId && (
                  <p className="text-xs text-warning-soft-foreground mt-1">
                    No account selected — refund will be recorded without an accounting entry.
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor={`refund-notes-${contract.id}`}>Notes (optional)</Label>
                <Textarea
                  rows={2}
                  id={`refund-notes-${contract.id}`}
                  value={refundNotes}
                  onChange={(e) => setRefundNotes(e.target.value)}
                  placeholder="e.g. Returned by bank transfer"
                  data-testid={`input-${testIdPrefix}-refund-notes`}
                />
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">
                  {tenantPays
                    ? "Posts: Dr Cash / Cr Security Deposits Paid — clears the asset and brings cash in."
                    : "Posts: Dr Tenant Deposits / Cr Cash — reduces the liability and pays out cash."}
                </p>
              </div>
            </div>;
  return (
    <div className="space-y-3 pt-3">
      <div className="bg-destructive-soft border border-destructive-soft-border rounded-md p-3 text-sm">
        <p className="font-semibold text-destructive-soft-foreground">Warning — Ending the contract will:</p>
        <ul className="list-disc ps-5 mt-1 text-destructive-soft-foreground text-xs">
          <li>Mark the unit as vacant</li>
          <li>Stop monthly auto-generation</li>
          <li>Remove future unpaid ledger rows beyond the end date</li>
          {refundGuarantee && refundAccountId && (
            <li className="text-warning-soft-foreground">
              Post guarantee refund of {fmtMoneyCurrency(refundAmount, contract.currency)}
            </li>
          )}
        </ul>
      </div>

      <div>
        <Label htmlFor={`end-date-${contract.id}`}>End Date *</Label>
        <Input
          id={`end-date-${contract.id}`}
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          data-testid={`input-${testIdPrefix}-end-date`}
        />
      </div>
      <div>
        <Label htmlFor={`end-notes-${contract.id}`}>Notes</Label>
        <Textarea
          rows={2}
          id={`end-notes-${contract.id}`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          data-testid={`input-${testIdPrefix}-end-notes`}
        />
      </div>

      {/* Guarantee refund section — only shown if there's something to refund */}
      {hasRemainingGuarantee && (
        <div className="border rounded-md p-3 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <p className="text-sm font-semibold">Refund Guarantee on Departure</p>
              <p className="text-xs text-muted-foreground">
                Remaining:{" "}
                <span className="font-semibold text-success-soft-foreground">
                  {fmtMoneyCurrency(remainingGuarantee, contract.currency)}
                </span>
                {usedAmount > 0 && (
                  <span className="ms-2 text-muted-foreground">
                    ({fmtMoneyCurrency(usedAmount, contract.currency)} already applied as rent)
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id={`refund-guar-${contract.id}`}
                checked={refundGuarantee}
                onChange={(e) => setRefundGuarantee(e.target.checked)}
                data-testid={`check-${testIdPrefix}-refund-guarantee`}
              />
              <Label htmlFor={`refund-guar-${contract.id}`} className="cursor-pointer text-sm">
                Refund {fmtMoneyCurrency(remainingGuarantee, contract.currency)} now
              </Label>
            </div>
          </div>
          {refundGuarantee && (
            renderAccountSearchSelect()
          )}
        </div>
      )}

      {invalidRefund && <p role="alert">Enter a positive refund up to the remaining guarantee.</p>}
      <ContractEndReview
        {...{
          apiBase,
          contract,
          unitId,
          endDate,
          refundGuarantee,
          refundAmount,
          refundAccountId,
          end,
          testIdPrefix,
          tenantPays,
          invalidRefund,
        }}
      />
    </div>
  );
}

function useEnd({
  apiBase,
  contract,
  endDate,
  notes,
  refundGuarantee,
  hasRemainingGuarantee,
  refundAmount,
  refundAccountId,
  refundNotes,
  toast,
  unitId,
  onClose,
}: {
  apiBase: string;
  contract: Contract;
  endDate: string;
  notes: string;
  refundGuarantee: boolean;
  hasRemainingGuarantee: boolean;
  refundAmount: string;
  refundAccountId: string;
  refundNotes: string;
  toast: ReturnType<typeof useToast>["toast"];
  unitId: number;
  onClose: () => void;
}) {
  return useMutation({
    mutationFn: () =>
      apiRequest("POST", `${apiBase}/contracts/${contract.id}/end`, {
        endDate,
        notes,
        refundGuarantee: refundGuarantee && hasRemainingGuarantee,
        refundAmount: refundGuarantee ? refundAmount : undefined,
        refundCashAccountId: refundGuarantee && refundAccountId ? parseInt(refundAccountId) : null,
        refundNotes: refundGuarantee ? refundNotes : undefined,
      }),
    onSuccess: () => {
      toast({
        title: "Contract ended",
        description: refundGuarantee
          ? `Unit vacated. Guarantee refund of ${fmtMoneyCurrency(refundAmount, contract.currency)} recorded.`
          : "Unit is now vacant.",
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unitId, "detail"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
      if (apiBase === API.properties.rental.path) {
        void queryClient.invalidateQueries({ queryKey: [API.accounts.ledger.path] });
      }
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });
}

function validRefund(value: string, remaining: number) {
  const amount = Number(value);
  return remaining > 0.005 && Number.isFinite(amount) && amount > 0 && amount <= Number(remaining.toFixed(2));
}
type ReviewProps = Pick<
  Parameters<typeof useEnd>[0],
  "apiBase" | "contract" | "unitId" | "endDate" | "refundGuarantee" | "refundAmount" | "refundAccountId"
> & { end: ReturnType<typeof useEnd>; testIdPrefix: string; tenantPays: boolean; invalidRefund: boolean };
function ContractEndReview(props: ReviewProps) {
  const {
    apiBase,
    contract,
    unitId,
    endDate,
    refundGuarantee,
    refundAmount,
    refundAccountId,
    end,
    testIdPrefix,
    tenantPays,
    invalidRefund,
  } = props;
  const blocked = !endDate || invalidRefund;
  return (
    <DialogFooter>
      <ConfirmDialog
        key={JSON.stringify([
          apiBase,
          contract.companyId,
          contract.id,
          unitId,
          endDate,
          refundGuarantee,
          refundAmount,
          refundAccountId,
        ])}
        trigger={
          <Button
            type="button"
            variant="destructive"
            disabled={blocked || end.isPending}
            data-testid={`button-${testIdPrefix}-end-contract`}
          >
            {end.isPending
              ? "Ending…"
              : refundGuarantee
                ? "End Contract & Refund Guarantee"
                : "End Contract & Vacate Unit"}
          </Button>
        }
        title="End this rental contract?"
        description={`Contract #${contract.id} · Unit #${unitId} · ${contract.tenantName} · ${endDate}. This vacates the unit, stops monthly charges and removes future unpaid rows.`}
        tone="destructive"
        confirmText="Confirm end of contract"
        loading={end.isPending}
        confirmDisabled={blocked}
        onConfirm={async () => {
          await end.mutateAsync();
        }}
      >
        {refundGuarantee && (
          <p className="text-sm">
            Guarantee refund: {fmtMoneyCurrency(refundAmount, contract.currency)}.{" "}
            {refundAccountId
              ? `${tenantPays ? "Receive into" : "Pay from"} account #${refundAccountId}.`
              : "Record the refund without an accounting entry."}
          </p>
        )}
      </ConfirmDialog>
    </DialogFooter>
  );
}
