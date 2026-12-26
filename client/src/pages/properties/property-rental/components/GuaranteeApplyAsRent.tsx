// Extracted from ./GuaranteeForm.tsx
import { LabelledInput, LabelledTextarea } from "@/components/ui/labelled-input";
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { Contract } from "../types";
import { fmtMoneyCurrency } from "../utils";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** What may still be used as rent. */
function RemainingGuaranteeText({ remainingForRent, contract }: { remainingForRent: number; contract: Contract }) {
  const { tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <span className="text-xs text-muted-foreground">
      {tNode("property-rental.remainingToApply", {
        fmtMoneyCurrency: (
          <span className="font-semibold text-success-soft-foreground">
            {fmtMoneyCurrency(remainingForRent, contract.currency)}
          </span>
        ),
      })}
    </span>
  );
}

export function GuaranteeApplyAsRent({
  remainingForRent,
  contract,
  tenantPays,
  setRentAmount,
  testIdPrefix,
  rentAmount,
  rentAmountNum,
  rentDate,
  setRentDate,
  rentNotes,
  setRentNotes,
  applyToRent,
}: {
  remainingForRent: number;
  contract: Contract;
  tenantPays: boolean;
  setRentAmount: Dispatch<SetStateAction<string>>;
  testIdPrefix: string;
  rentAmount: string;
  rentAmountNum: number;
  rentDate: string;
  setRentDate: Dispatch<SetStateAction<string>>;
  rentNotes: string;
  setRentNotes: Dispatch<SetStateAction<string>>;
  applyToRent: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="border rounded-md p-3 space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm font-semibold">{t("property-rental.applyGuaranteeAsRent")}</p>
        {remainingForRent > 0 && <RemainingGuaranteeText remainingForRent={remainingForRent} contract={contract} />}
      </div>
      <p className="text-xs text-muted-foreground">
        {tenantPays ? t("property-rental.coversRentFromThe") : t("property-rental.coversRentFromThe2")}
      </p>
      {remainingForRent <= 0 && (
        <p className="text-xs font-medium text-destructive">{t("property-rental.guaranteeFullyAppliedAs")}</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label htmlFor={`${testIdPrefix}-guarantee-rent-amount`}>{t("property-rental.amount")}</Label>
            {remainingForRent > 0 && (
              <button
                type="button"
                className="text-xs text-primary underline"
                onClick={() => setRentAmount(remainingForRent.toFixed(2))}
                data-testid={`button-${testIdPrefix}-guarantee-rent-max`}
              >
                {t("property-rental.useAllRemaining")}
              </button>
            )}
          </div>
          <NumericInput
            id={`${testIdPrefix}-guarantee-rent-amount`}
            step="0.01"
            min="0.01"
            max={remainingForRent}
            value={rentAmount}
            onChange={(e) => setRentAmount(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-rent-amount`}
          />
          {rentAmountNum > remainingForRent && remainingForRent > 0 && (
            <p className="text-xs text-destructive mt-1">
              {tNode("property-rental.exceedsRemainingBalanceOf", {
                fmtMoneyCurrency: fmtMoneyCurrency(remainingForRent, contract.currency),
              })}
            </p>
          )}
        </div>
        <LabelledInput
          label={t("property-rental.applyFromDate")}
          wrapperClassName=""
          type="date"
          value={rentDate}
          onChange={(e) => setRentDate(e.target.value)}
          className="mt-1"
          data-testid={`input-${testIdPrefix}-guarantee-rent-date`}
        />
        <LabelledTextarea
          label={t("property-rental.notesOptional")}
          wrapperClassName="sm:col-span-2"
          rows={2}
          value={rentNotes}
          onChange={(e) => setRentNotes(e.target.value)}
          placeholder={t("property-rental.eGAppliedTo")}
          data-testid={`input-${testIdPrefix}-guarantee-rent-notes`}
        />
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => applyToRent.mutate()}
          disabled={
            !rentAmount ||
            !rentDate ||
            applyToRent.isPending ||
            remainingForRent <= 0 ||
            rentAmountNum > remainingForRent
          }
          data-testid={`button-${testIdPrefix}-guarantee-apply-rent`}
        >
          {applyToRent.isPending ? t("property-rental.applying") : t("property-rental.applyAsRent")}
        </Button>
      </div>
    </div>
  );
}
