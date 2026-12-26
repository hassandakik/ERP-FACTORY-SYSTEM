// Extracted from ./CashBankReconciliation.tsx to keep that module under the source-size cap.
import { LabelledInput } from "@/components/ui/labelled-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCashBankReconciliationState } from "./useCashBankReconciliationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";
import { type Preview } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";

export function CashBankReconciliationCardSection({
  busy,
  file,
  form,
  importMutation,
  preview,
  previewMutation,
  setFile,
  setForm,
  setPreview,
}: Pick<
  ReturnType<typeof useCashBankReconciliationState>,
  "busy" | "file" | "form" | "importMutation" | "preview" | "previewMutation" | "setFile" | "setForm" | "setPreview"
>) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cash-bank-reconciliation.t2ImportStatementCsv")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("cash-bank-reconciliation.fileHeadersDateAmount")}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.currency")}
            maxLength={3}
            value={form.currency}
            onChange={(e) => {
              setForm((x) => ({ ...x, currency: e.target.value.toUpperCase() }));
              setPreview(null);
            }}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.periodStart")}
            type="date"
            value={form.periodStart}
            onChange={(e) => {
              setForm((x) => ({ ...x, periodStart: e.target.value }));
              setPreview(null);
            }}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.periodEnd")}
            type="date"
            value={form.periodEnd}
            onChange={(e) => {
              setForm((x) => ({ ...x, periodEnd: e.target.value }));
              setPreview(null);
            }}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.statementOpeningBalance")}
            value={form.openingBalance}
            onChange={(e) => {
              setForm((x) => ({ ...x, openingBalance: e.target.value }));
              setPreview(null);
            }}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.statementClosingBalance")}
            value={form.closingBalance}
            onChange={(e) => {
              setForm((x) => ({ ...x, closingBalance: e.target.value }));
              setPreview(null);
            }}
          />
          <LabelledInput
            wrapperClassName=""
            label={t("cash-bank-reconciliation.statementFile")}
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy || !file} onClick={() => previewMutation.mutate()}>
            {previewMutation.isPending
              ? t("cash-bank-reconciliation.previewing")
              : t("cash-bank-reconciliation.previewImport")}
          </Button>
          <Button disabled={busy || !file || !preview?.balanced} onClick={() => importMutation.mutate()}>
            {importMutation.isPending
              ? t("cash-bank-reconciliation.importing")
              : t("cash-bank-reconciliation.importBalancedStatement")}
          </Button>
        </div>
        {preview && <ImportPreviewResult preview={preview} />}
      </CardContent>
    </Card>
  );
}

function ImportPreviewResult({ preview }: { preview: Preview }) {
  const { tNode, t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <div className="rounded-md border p-3 text-sm space-y-1">
      <p>
        {tNode("cash-bank-reconciliation.transactionsCalculatedClosingS", {
          rowCount: preview.rowCount,
          calculatedClosing: <strong>{preview.calculatedClosing}</strong>,
          suppliedClosing: <strong>{preview.suppliedClosing}</strong>,
        })}
      </p>
      <p className={preview.balanced ? "text-foreground" : "text-destructive"}>
        {preview.balanced
          ? t("cash-bank-reconciliation.amountsReconcileSafeTo")
          : t("cash-bank-reconciliation.theImportedMovementsDo")}
      </p>
    </div>
  );
}
