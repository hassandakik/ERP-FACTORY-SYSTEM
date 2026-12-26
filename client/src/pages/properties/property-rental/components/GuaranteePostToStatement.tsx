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

export function GuaranteePostToStatement({
  tenantPays,
  postAmount,
  setPostAmount,
  testIdPrefix,
  postDate,
  setPostDate,
  cashAccounts,
  postAccountId,
  setPostAccountId,
  postNotes,
  setPostNotes,
  post,
}: {
  tenantPays: boolean;
  postAmount: string;
  setPostAmount: Dispatch<SetStateAction<string>>;
  testIdPrefix: string;
  postDate: string;
  setPostDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[];
  postAccountId: string;
  setPostAccountId: Dispatch<SetStateAction<string>>;
  postNotes: string;
  setPostNotes: Dispatch<SetStateAction<string>>;
  post: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="border rounded-md p-3 space-y-3">
      <p className="text-sm font-semibold">
        {tenantPays ? t("property-rental.postGuaranteePaid") : t("property-rental.postGuaranteeToStatement")}
      </p>
      <p className="text-xs text-muted-foreground">
        {tenantPays ? (
          <>
            {t("property-rental.recordsGuaranteePaidOut")}{" "}
            <span className="font-medium text-warning-soft-foreground">{t("property-rental.selectAnAccountTo")}</span>
          </>
        ) : (
          <>
            {t("property-rental.recordsGuaranteeReceivedDr2")}{" "}
            <span className="font-medium text-warning-soft-foreground">{t("property-rental.selectAnAccountTo")}</span>
          </>
        )}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabelledNumericInput
          label={t("property-rental.amount2")}
          wrapperClassName=""
          step="0.01"
          value={postAmount}
          onChange={(e) => setPostAmount(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-post`}
        />
        <LabelledInput
          label={t("property-rental.date")}
          wrapperClassName=""
          type="date"
          value={postDate}
          onChange={(e) => setPostDate(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-date`}
        />
        <div className="sm:col-span-2">
          <AccountSearchSelect
            label={tenantPays ? t("property-rental.cashAccountPaidFrom") : t("property-rental.accountWhereDepositIs")}
            accounts={cashAccounts}
            value={postAccountId}
            onChange={setPostAccountId}
            placeholder={t("property-rental.selectAccount")}
            testId={`select-${testIdPrefix}-guarantee-cash`}
          />
        </div>
        <LabelledTextarea
          label={t("property-rental.notes")}
          wrapperClassName="sm:col-span-2"
          rows={2}
          value={postNotes}
          onChange={(e) => setPostNotes(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-notes`}
        />
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => post.mutate()}
          disabled={!postAmount || post.isPending}
          data-testid={`button-${testIdPrefix}-post-guarantee`}
        >
          {post.isPending ? t("property-rental.posting") : t("property-rental.postToStatement")}
        </Button>
      </div>
    </div>
  );
}
