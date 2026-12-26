import { guaranteePaid } from "../paidStatus";
// Extracted from ./GuaranteeForm.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Contract } from "../types";
import { fmtMoneyCurrency } from "../utils";
import type { UseMutationResult } from "@tanstack/react-query";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function GuaranteeSummary({
  contract,
  resetGuarantee,
  testIdPrefix,
  usedAmount,
  totalGuarantee,
  hasGuaranteeApplied,
  remainingGuarantee,
}: {
  contract: Contract;
  resetGuarantee: UseMutationResult<Response, ClientErrorLike, void, unknown>;
  testIdPrefix: string;
  usedAmount: number;
  totalGuarantee: number;
  hasGuaranteeApplied: boolean;
  remainingGuarantee: number;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="bg-muted/40 rounded-md p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-sm">
        <span className="text-muted-foreground">{t("property-rental.totalGuarantee2")}</span>
        <span className="font-bold">{fmtMoneyCurrency(contract.guaranteeAmount, contract.currency)}</span>
        <Badge variant={contract.guaranteePostedToStatement ? "default" : "destructive"} className="text-xs">
          {guaranteePaid(contract) && testIdPrefix.startsWith("erp-")
            ? t("property-rental.paid2")
            : contract.guaranteePostedToStatement
              ? t("property-rental.active")
              : t("property-rental.notPosted")}
        </Badge>
        {contract.guaranteePostedToStatement && (
          <Button
            size="sm"
            variant="outline"
            className="ms-auto text-xs"
            disabled={resetGuarantee.isPending}
            onClick={voidAsync(async () => {
              if (await confirmDestructive(t("property-rental.reset"))) resetGuarantee.mutate();
            })}
            data-testid={`button-${testIdPrefix}-guarantee-reset`}
          >
            {resetGuarantee.isPending ? t("property-rental.resetting") : t("property-rental.resetStatus")}
          </Button>
        )}
      </div>
      {usedAmount > 0 && (
        <div className="grid grid-cols-1 gap-2 pt-1 border-t border-border/40 text-xs min-[400px]:grid-cols-3 [&_p]:wrap-anywhere">
          <div>
            <p className="text-muted-foreground">{t("property-rental.total")}</p>
            <p className="font-semibold tabular-nums">{fmtMoneyCurrency(totalGuarantee, contract.currency)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">
              {hasGuaranteeApplied ? t("property-rental.appliedAsRent") : t("property-rental.usedPosted")}
            </p>
            <p className="font-semibold tabular-nums text-warning-soft-foreground">
              {fmtMoneyCurrency(usedAmount, contract.currency)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">{t("property-rental.remainingToPost")}</p>
            <p
              className={`font-semibold tabular-nums ${remainingGuarantee <= 0 ? "text-destructive" : "text-success-soft-foreground"}`}
            >
              {fmtMoneyCurrency(remainingGuarantee, contract.currency)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
