// Ignore-proforma approval controls for the container loading scan panel.
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";
import type { useIgnoreProformaApproval } from "./useIgnoreProformaApproval";

type IgnoreProformaApproval = ReturnType<typeof useIgnoreProformaApproval>;
type IgnoreProformaButtonProps = {
  model: FactoryContainerLoadingScanModel;
  approval: IgnoreProformaApproval["query"];
  approvalAction: IgnoreProformaApproval["mutation"];
  allowed: boolean;
  pending: boolean;
};
type IgnoreProformaReviewProps = {
  model: FactoryContainerLoadingScanModel;
  state: NonNullable<IgnoreProformaApproval["query"]["data"]>;
  approvalAction: IgnoreProformaApproval["mutation"];
};

export function IgnoreProformaApprovalNotes({
  model,
  approval,
}: Pick<IgnoreProformaButtonProps, "model" | "approval">) {
  const state = approval.data;
  return (
    <>
      {model.canChangeExistingRecords && approval.isError && (
        <p className="mb-2 text-xs text-muted-foreground">{model.tr("ignoreApprovalUnavailable")}</p>
      )}
      {state?.status === "rejected" && !state.allowed && (
        <p className="mb-2 text-xs text-muted-foreground">{model.tr("ignoreApprovalRejected")}</p>
      )}
    </>
  );
}

export function IgnoreProformaApprovalRequests({ model, state, approvalAction }: IgnoreProformaReviewProps) {
  return (
    <div
      className="mb-3 space-y-2 rounded-lg border border-warning-soft-border bg-warning-soft p-3"
      data-testid="ignore-proforma-approval-requests"
    >
      <p className="text-sm font-semibold">{model.tr("ignoreApprovalReview")}</p>
      {state.pending.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 break-words text-sm">{row.requestedByUsername}</span>
          <Button
            size="sm"
            disabled={approvalAction.isPending}
            onClick={() => approvalAction.mutate({ action: "approve", requestId: row.id })}
          >
            {model.tr("ignoreApprove")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={approvalAction.isPending}
            onClick={() => approvalAction.mutate({ action: "reject", requestId: row.id })}
          >
            {model.tr("ignoreReject")}
          </Button>
        </div>
      ))}
    </div>
  );
}

function ignoreProformaTitle(model: FactoryContainerLoadingScanModel, allowed: boolean) {
  if (model.ignoreProforma) return model.tr("ignoreProformaOnTitle");
  return allowed ? model.tr("ignoreProformaOffTitle") : model.tr("ignoreApprovalRequired");
}

function ignoreProformaLabel(model: FactoryContainerLoadingScanModel, allowed: boolean, pending: boolean) {
  if (model.ignoreProforma) return model.tr("ignoreOn");
  if (pending && !allowed) return model.tr("ignoreApprovalPending");
  return allowed ? model.tr("ignoreProforma") : model.tr("ignoreApprovalRequired");
}

export function IgnoreProformaButton({ model, approval, approvalAction, allowed, pending }: IgnoreProformaButtonProps) {
  const state = approval.data;
  return (
    <Button
      type="button"
      size="sm"
      variant={model.ignoreProforma ? "default" : "outline"}
      onClick={() => {
        if (model.ignoreProforma || allowed) model.toggleIgnoreProforma();
        else approvalAction.mutate({ action: "request" });
      }}
      disabled={
        ((!state || approval.isError) && !model.ignoreProforma) || approvalAction.isPending || (pending && !allowed)
      }
      aria-pressed={model.ignoreProforma}
      className={
        model.ignoreProforma
          ? "min-w-0 bg-warning px-2 text-warning-foreground hover:bg-warning/90 sm:px-3"
          : "min-w-0 px-2 text-muted-foreground sm:px-3"
      }
      title={ignoreProformaTitle(model, allowed)}
      data-testid="button-ignore-proforma"
    >
      <ShieldOff className="h-3.5 w-3.5 shrink-0 sm:me-1.5" />
      <span className="hidden truncate min-[360px]:inline">{ignoreProformaLabel(model, allowed, pending)}</span>
    </Button>
  );
}
