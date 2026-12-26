import type { SpSetupStatus } from "./SpSetupPanelParts";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { type GoldenCoastSetupStatus } from "./SpSetupPanelParts";
import { SpMessage } from "@/i18n/catalog/sp";

export function renderMissingLinks(supplierLinkGapCount: number) {
  return supplierLinkGapCount > 0 ? (
    <div className="flex items-start gap-2 text-sm text-warning-soft-foreground bg-warning-soft rounded-md p-3">
      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
      <span>
        <SpMessage k="sp.goodsOtwVouchersNeed" params={{ count: Number(supplierLinkGapCount), supplierLinkGapCount }} />
      </span>
    </div>
  ) : (
    <div className="flex items-start gap-2 text-sm text-success-soft-foreground bg-success-soft rounded-md p-3">
      <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
      <span>
        <SpMessage k="sp.containerSuppliersAndGoods" />
      </span>
    </div>
  );
}

export function renderAccountStatus(status: SpSetupStatus | undefined) {
  return (
    status?.spAccounts &&
    status.spAccounts.length > 0 && (
      <div className="grid gap-1.5">
        {status.spAccounts.map((acct) => (
          <div
            key={acct.id}
            className="flex items-center justify-between text-sm py-1 border-b border-border/40 last:border-0"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground w-24">{acct.code}</span>
              <span>{acct.name}</span>
              {acct.isHidden && (
                <Badge variant="secondary" className="text-xs py-0">
                  <SpMessage k="sp.hidden" />
                </Badge>
              )}
            </div>
            <span className="text-xs text-muted-foreground">{acct.accountType}</span>
          </div>
        ))}
      </div>
    )
  );
}

export function countSetupIssues(
  status: SpSetupStatus | undefined,
  goldenCoastScoped: GoldenCoastSetupStatus | undefined,
  goldenCoastBase: GoldenCoastSetupStatus | undefined
) {
  const requiredAccountCount = status?.requiredAccountCount ?? status?.spAccounts?.length ?? 0;
  const supplierLinkGapCount = Number(status?.supplierVoucherLinkGapCount ?? 0);
  const goldenCoast: GoldenCoastSetupStatus | undefined = goldenCoastScoped ?? goldenCoastBase ?? status?.goldenCoast;
  return { requiredAccountCount, supplierLinkGapCount, goldenCoast };
}
