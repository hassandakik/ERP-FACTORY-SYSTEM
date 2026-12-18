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
  return (
    <div className="bg-muted/40 rounded-md p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-sm">
        <span className="text-muted-foreground">Total guarantee:</span>
        <span className="font-bold">{fmtMoneyCurrency(contract.guaranteeAmount, contract.currency)}</span>
        <Badge variant={contract.guaranteePostedToStatement ? "default" : "destructive"} className="text-xs">
          {guaranteePaid(contract) && testIdPrefix.startsWith("erp-")
            ? "Paid"
            : contract.guaranteePostedToStatement
              ? "Active"
              : "Not Posted"}
        </Badge>
        {contract.guaranteePostedToStatement && (
          <Button
            size="sm"
            variant="outline"
            className="ms-auto text-xs"
            disabled={resetGuarantee.isPending}
            onClick={voidAsync(async () => {
              if (await confirmDestructive("Reset")) resetGuarantee.mutate();
            })}
            data-testid={`button-${testIdPrefix}-guarantee-reset`}
          >
            {resetGuarantee.isPending ? "Resetting…" : "Reset Status"}
          </Button>
        )}
      </div>
      {usedAmount > 0 && (
        <div className="grid grid-cols-1 gap-2 pt-1 border-t border-border/40 text-xs min-[400px]:grid-cols-3 [&_p]:wrap-anywhere">
          <div>
            <p className="text-muted-foreground">Total</p>
            <p className="font-semibold tabular-nums">{fmtMoneyCurrency(totalGuarantee, contract.currency)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">{hasGuaranteeApplied ? "Applied as rent" : "Used / Posted"}</p>
            <p className="font-semibold tabular-nums text-warning-soft-foreground">
              {fmtMoneyCurrency(usedAmount, contract.currency)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Remaining to post</p>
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
