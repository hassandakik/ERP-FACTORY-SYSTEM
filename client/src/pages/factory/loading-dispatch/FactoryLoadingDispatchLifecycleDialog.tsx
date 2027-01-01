import { formatOrDash } from "@/lib/format";
// Extracted from ./FactoryLoadingDispatchLifecycle.tsx
import { ErrorText } from "@/components/error-help/ErrorText";
import { AlertTriangle, CheckCircle2, FileSearch, LockKeyhole, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, useFactoryLoadingDispatchLifecycleState } from "./useFactoryLoadingDispatchLifecycleState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";

export function FactoryLoadingDispatchLifecycleDialog({
  canConfirmEnd,
  closeOpen,
  closeForm,
  dispatchId,
  endMutation,
  hasApproval,
  issues,
  navigate,
  orderId,
  preview,
  s,
  setCloseOpen,
  supervisory,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchLifecycleState>,
  | "canConfirmEnd"
  | "closeOpen"
  | "closeForm"
  | "dispatchId"
  | "endMutation"
  | "hasApproval"
  | "issues"
  | "navigate"
  | "orderId"
  | "preview"
  | "s"
  | "setCloseOpen"
  | "supervisory"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <FormDialog
      open={closeOpen}
      onOpenChange={(v) => {
        if (endMutation.isPending) return;
        setCloseOpen(v);
      }}
      form={closeForm}
      title={
        <span className="flex items-center gap-2">
          <LockKeyhole className="h-5 w-5 text-brand-soft-foreground" /> {t("factory-loading.endDispatch")}
        </span>
      }
      description={t("factory-loading.reviewTheCurrentPhysical")}
      resetValues={{ discrepancyReason: "" }}
      onSubmit={() => endMutation.mutateAsync()}
      pending={endMutation.isPending}
      submit={{
        disabled: !canConfirmEnd || preview.isFetching,
        label: (
          <>
            <LockKeyhole className="me-1.5 h-4 w-4" />
            {hasApproval ? t("factory-loading.approveEnd") : t("factory-loading.endLockDispatch")}
          </>
        ),
        testId: "button-confirm-end-dispatch",
      }}
      otherErrors="caller"
      contentClassName="max-h-[90vh] max-w-xl overflow-y-auto"
    >
      {preview.isPending && (
        <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.checkingExpectedBalesScans")}
        </div>
      )}
      {preview.isError && (
        <ErrorText
          role="alert"
          className="rounded-lg border border-destructive-soft-border p-3 text-sm text-destructive-soft-foreground"
        >
          {errorMessage(preview.error)}
          <Button type="button" size="sm" variant="outline" className="ms-2" onClick={() => void preview.refetch()}>
            {t("factory-loading.retry")}
          </Button>
        </ErrorText>
      )}
      {preview.data && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                [t("factory-loading.scannedBales"), formatOrDash(s?.verifiedBales)],
                [t("factory-loading.scannedKg"), formatOrDash(s?.verifiedWeightKg)],
                [t("factory-loading.unexpected"), formatOrDash(s?.unexpectedBales)],
              ] as const
            ).map(([name, value]) => (
              <div className="rounded-lg bg-muted p-2.5 dark:bg-[hsl(var(--factory-hue)_58%_10%)]" key={name}>
                <p className="text-[11px] text-muted-foreground">{name}</p>
                <p className="mt-1 font-mono text-lg font-bold">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("factory-loading.noExpectedAllocationIs")}</p>
          {issues.length ? (
            <div className="space-y-2 rounded-xl border border-warning-soft-border bg-warning-soft p-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-warning-soft-foreground">
                <AlertTriangle className="h-4 w-4" />{" "}
                {tNode("factory-loading.discrepancyCheckSNeed", { count: issues.length })}
              </p>
              <ul className="list-inside list-disc space-y-1 text-xs text-warning-soft-foreground">
                {issues.map((issue) => (
                  <li key={issue.code}>
                    {issue.label}
                    {issue.count !== undefined ? " (" + formatOrDash(issue.count) + ")" : ""}
                  </li>
                ))}
              </ul>
              {supervisory ? (
                <FormTextareaField
                  control={closeForm.control}
                  name="discrepancyReason"
                  label={t("factory-loading.supervisorReasonForClosing")}
                  description={t("factory-loading.required101000")}
                  testId="input-dispatch-closure-reason"
                  textareaProps={{
                    maxLength: 1000,
                    rows: 3,
                    placeholder: t("factory-loading.explainTheUnexpectedScanned"),
                  }}
                />
              ) : (
                <p className="text-xs font-semibold text-warning-soft-foreground">
                  {t("factory-loading.onlyAdminOwnerOr")}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-success-soft-border bg-success-soft p-3 text-sm text-success-soft-foreground">
              <CheckCircle2 className="h-4 w-4" /> {t("factory-loading.noScanAnomaliesFound")}
            </div>
          )}
          {issues.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCloseOpen(false);
                navigate("/factory/sales/loading/dispatch/" + orderId + "/" + dispatchId + "/compare");
              }}
              data-testid="button-review-dispatch-close-differences"
            >
              <FileSearch className="me-1.5 h-4 w-4" /> {t("factory-loading.reviewBarcodeDifferences")}
            </Button>
          )}
          {!preview.data.hasAnyScans && (
            <p className="text-xs font-medium text-destructive-soft-foreground">
              {t("factory-loading.youMustPhysicallyVerify")}
            </p>
          )}
          <p className="rounded-lg border p-3 text-xs">{t("factory-loading.byConfirmingYouAttest")}</p>
        </div>
      )}
    </FormDialog>
  );
}
