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
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** What is left of the guarantee. */
function GuaranteeRefundSummary({
  remainingGuarantee,
  contract,
  usedAmount,
}: {
  remainingGuarantee: number;
  contract: Contract;
  usedAmount: number;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div>
      <p className="text-sm font-semibold">{t("property-rental.refundGuaranteeOnDeparture")}</p>
      <p className="text-xs text-muted-foreground">
        {tNode("property-rental.remaining", {
          fmtMoneyCurrency: (
            <span className="font-semibold text-success-soft-foreground">
              {fmtMoneyCurrency(remainingGuarantee, contract.currency)}
            </span>
          ),
        })}
        {usedAmount > 0 && (
          <span className="ms-2 text-muted-foreground">
            {tNode("property-rental.alreadyAppliedAsRent", {
              fmtMoneyCurrency: fmtMoneyCurrency(usedAmount, contract.currency),
            })}
          </span>
        )}
      </p>
    </div>
  );
}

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
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const { toast } = useToast();
  const tenantPays = apiBase.includes("/erp/") || apiBase.includes("/factory/");

  const [endDate, setEndDate] = useState(getAppDate);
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

  const renderAccountSearchSelect = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border/40">
      <div>
        <Label htmlFor={`refund-amount-${contract.id}`}>{t("property-rental.refundAmount")}</Label>
        <NumericInput
          step="0.01"
          id={`refund-amount-${contract.id}`}
          value={refundAmount}
          onChange={(e) => setRefundAmount(e.target.value)}
          data-testid={`input-${testIdPrefix}-refund-amount`}
        />
      </div>
      <div className="sm:col-span-2">
        <AccountSearchSelect
          label={tenantPays ? t("property-rental.cashAccountReceivedBack") : t("property-rental.cashAccountPaidOut")}
          accounts={cashAccounts}
          value={refundAccountId}
          onChange={setRefundAccountId}
          placeholder={t("property-rental.selectAccount")}
          testId={`select-${testIdPrefix}-refund-account`}
        />
        {refundGuarantee && !refundAccountId && (
          <p className="text-xs text-warning-soft-foreground mt-1">{t("property-rental.noAccountSelectedRefund")}</p>
        )}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`refund-notes-${contract.id}`}>{t("property-rental.notesOptional")}</Label>
        <Textarea
          rows={2}
          id={`refund-notes-${contract.id}`}
          value={refundNotes}
          onChange={(e) => setRefundNotes(e.target.value)}
          placeholder={t("property-rental.eGReturnedBy")}
          data-testid={`input-${testIdPrefix}-refund-notes`}
        />
      </div>
      <div className="sm:col-span-2">
        <p className="text-xs text-muted-foreground">
          {tenantPays ? t("property-rental.postsDrCashCr") : t("property-rental.postsDrTenantDeposits")}
        </p>
      </div>
    </div>
  );
  return (
    <div className="space-y-3 pt-3">
      <div className="bg-destructive-soft border border-destructive-soft-border rounded-md p-3 text-sm">
        <p className="font-semibold text-destructive-soft-foreground">
          {t("property-rental.warningEndingTheContract")}
        </p>
        <ul className="list-disc ps-5 mt-1 text-destructive-soft-foreground text-xs">
          <li>{t("property-rental.markTheUnitAs")}</li>
          <li>{t("property-rental.stopMonthlyAutoGeneration")}</li>
          <li>{t("property-rental.removeFutureUnpaidLedger")}</li>
          {refundGuarantee && refundAccountId && (
            <li className="text-warning-soft-foreground">
              {tNode("property-rental.postGuaranteeRefundOf", {
                fmtMoneyCurrency: fmtMoneyCurrency(refundAmount, contract.currency),
              })}
            </li>
          )}
        </ul>
      </div>

      <div>
        <Label htmlFor={`end-date-${contract.id}`}>{t("property-rental.endDate")}</Label>
        <Input
          id={`end-date-${contract.id}`}
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          data-testid={`input-${testIdPrefix}-end-date`}
        />
      </div>
      <div>
        <Label htmlFor={`end-notes-${contract.id}`}>{t("property-rental.notes")}</Label>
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
            <GuaranteeRefundSummary
              remainingGuarantee={remainingGuarantee}
              contract={contract}
              usedAmount={usedAmount}
            />
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id={`refund-guar-${contract.id}`}
                checked={refundGuarantee}
                onChange={(e) => setRefundGuarantee(e.target.checked)}
                data-testid={`check-${testIdPrefix}-refund-guarantee`}
              />
              <Label htmlFor={`refund-guar-${contract.id}`} className="cursor-pointer text-sm">
                {tNode("property-rental.refundNow", {
                  fmtMoneyCurrency: fmtMoneyCurrency(remainingGuarantee, contract.currency),
                })}
              </Label>
            </div>
          </div>
          {refundGuarantee && renderAccountSearchSelect()}
        </div>
      )}

      {invalidRefund && <p role="alert">{t("property-rental.enterAPositiveRefund")}</p>}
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
  const { t } = useModuleTranslation(propertyRentalCatalog);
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
        title: t("property-rental.contractEnded"),
        description: refundGuarantee
          ? t("property-rental.unitVacatedGuaranteeRefund", {
              fmtMoneyCurrency: String(fmtMoneyCurrency(refundAmount, contract.currency)),
            })
          : t("property-rental.unitIsNowVacant"),
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unitId, "detail"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
      if (apiBase === API.properties.rental.path) {
        void queryClient.invalidateQueries({ queryKey: [API.accounts.ledger.path] });
      }
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("property-rental.updateFailed") }),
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
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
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
              ? t("property-rental.ending")
              : refundGuarantee
                ? t("property-rental.endContractRefundGuarantee")
                : t("property-rental.endContractVacateUnit")}
          </Button>
        }
        title={t("property-rental.endThisRentalContract")}
        description={t("property-rental.contractUnitThisVacates", {
          id: String(contract.id),
          unitId: String(unitId),
          tenantName: String(contract.tenantName),
          endDate: String(endDate),
        })}
        tone="destructive"
        confirmText={t("property-rental.confirmEndOfContract")}
        loading={end.isPending}
        confirmDisabled={blocked}
        onConfirm={async () => {
          await end.mutateAsync();
        }}
      >
        {refundGuarantee && (
          <p className="text-sm">
            {tNode("property-rental.guaranteeRefund", {
              fmtMoneyCurrency: fmtMoneyCurrency(refundAmount, contract.currency),
              value: refundAccountId
                ? t("property-rental.account2", {
                    value: String(tenantPays ? t("property-rental.receiveInto") : t("property-rental.payFrom")),
                    refundAccountId: String(refundAccountId),
                  })
                : t("property-rental.recordTheRefundWithout"),
            })}
          </p>
        )}
      </ConfirmDialog>
    </DialogFooter>
  );
}
