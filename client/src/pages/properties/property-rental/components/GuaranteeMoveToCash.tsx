// Extracted from ./GuaranteeForm.tsx
import { LabelledInput, LabelledNumericInput, LabelledTextarea } from "@/components/ui/labelled-input";
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import type { CashAccount } from "../types";
import { AccountSearchSelect } from "./AccountSearchSelect";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** What moving the guarantee does to the accounts. */
function MoveToCashEffect({ tenantPays }: { tenantPays: boolean }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tenantPays ? t("property-rental.recoversGuaranteeReturnedBy") : t("property-rental.recordsGuaranteeReceivedDr")}
    </p>
  );
}

export function GuaranteeMoveToCash({
  tenantPays,
  moveAmount,
  setMoveAmount,
  testIdPrefix,
  moveDate,
  setMoveDate,
  cashAccounts,
  moveAccountId,
  setMoveAccountId,
  moveNotes,
  setMoveNotes,
  moveToCash,
}: {
  tenantPays: boolean;
  moveAmount: string;
  setMoveAmount: Dispatch<SetStateAction<string>>;
  testIdPrefix: string;
  moveDate: string;
  setMoveDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[];
  moveAccountId: string;
  setMoveAccountId: Dispatch<SetStateAction<string>>;
  moveNotes: string;
  setMoveNotes: Dispatch<SetStateAction<string>>;
  moveToCash: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="border rounded-md p-3 space-y-3">
      <p className="text-sm font-semibold">
        {tenantPays ? t("property-rental.recoverGuarantee") : t("property-rental.moveGuaranteeToCash")}
      </p>
      <MoveToCashEffect tenantPays={tenantPays} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabelledNumericInput
          label={t("property-rental.amount2")}
          wrapperClassName=""
          step="0.01"
          value={moveAmount}
          onChange={(e) => setMoveAmount(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-amount`}
        />
        <LabelledInput
          label={t("property-rental.date")}
          wrapperClassName=""
          type="date"
          value={moveDate}
          onChange={(e) => setMoveDate(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-date`}
        />
        <div className="sm:col-span-2">
          <AccountSearchSelect
            label={tenantPays ? t("property-rental.cashAccountReceivedInto") : t("property-rental.targetCashAccount")}
            accounts={cashAccounts}
            value={moveAccountId}
            onChange={setMoveAccountId}
            placeholder={t("property-rental.selectCashAccount")}
            testId={`select-${testIdPrefix}-guarantee-move-cash`}
          />
        </div>
        <LabelledTextarea
          label={t("property-rental.notes")}
          wrapperClassName="sm:col-span-2"
          rows={2}
          value={moveNotes}
          onChange={(e) => setMoveNotes(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-notes`}
        />
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => moveToCash.mutate()}
          disabled={!moveAmount || !moveAccountId || moveToCash.isPending}
          data-testid={`button-${testIdPrefix}-guarantee-move-cash`}
        >
          {moveToCash.isPending
            ? tenantPays
              ? t("property-rental.recovering")
              : t("property-rental.moving")
            : tenantPays
              ? t("property-rental.recoverToCash")
              : t("property-rental.moveToCash")}
        </Button>
      </div>
    </div>
  );
}
