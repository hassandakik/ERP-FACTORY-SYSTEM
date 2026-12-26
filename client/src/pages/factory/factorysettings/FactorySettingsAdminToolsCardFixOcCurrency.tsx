// Extracted from ./FactorySettingsAdminTools.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { AlertTriangle, CheckCircle, DollarSign, Loader2, Search } from "lucide-react";
import { useFactorySettingsAdminToolsState } from "./useFactorySettingsAdminToolsState";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";

export function FactorySettingsAdminToolsCardFixOcCurrency({
  ocFixMutation,
  ocFixResult,
  ocPreview,
  ocPreviewMutation,
}: Pick<
  ReturnType<typeof useFactorySettingsAdminToolsState>,
  "ocFixMutation" | "ocFixResult" | "ocPreview" | "ocPreviewMutation"
>) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  return (
    <Card data-testid="card-fix-oc-currency">
      <FixOtherChargesCurrencyCardHeader />
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={() => ocPreviewMutation.mutate()}
            disabled={ocPreviewMutation.isPending || ocFixMutation.isPending}
            data-testid="button-oc-currency-preview"
          >
            {ocPreviewMutation.isPending ? (
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
            ) : (
              <Search className="h-4 w-4 me-2" />
            )}
            {t("factory-setup.preview")}
          </Button>
          {ocPreview && ocPreview.length > 0 && (
            <Button
              onClick={() => ocFixMutation.mutate(ocPreview.map((container) => container.containerId))}
              disabled={ocFixMutation.isPending}
              data-testid="button-oc-currency-apply"
            >
              {ocFixMutation.isPending ? (
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
              ) : (
                <DollarSign className="h-4 w-4 me-2" />
              )}
              {tNode("factory-setup.applyFixRePost", { count: ocPreview.length })}
            </Button>
          )}
        </div>

        {ocPreview && ocPreview.length > 0 && (
          <div className="space-y-2" data-testid="section-oc-preview">
            <div className="flex items-center gap-2 text-sm text-warning-soft-foreground p-2 bg-warning-soft rounded-md">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {tNode("factory-setup.foundContainersWithNon", {
                  count: ocPreview.length,
                  count2: <strong>{ocPreview.length}</strong>,
                })}
              </span>
            </div>
            <div className="border rounded-md overflow-hidden">
              <DataTable
                columns={previewColumns()}
                rows={ocPreview.flatMap((container) =>
                  container.charges.map((charge, chargeIndex) => ({ container, charge, chargeIndex }))
                )}
                rowKey={(row) => `${row.container.containerId}-${row.chargeIndex}`}
                rowProps={(row) => ({
                  "data-testid": `row-oc-preview-${row.container.containerId}-${row.chargeIndex}`,
                })}
              />
            </div>
          </div>
        )}

        {ocFixResult && (
          <div className="flex items-center gap-2 p-3 rounded-md bg-muted text-sm" data-testid="text-oc-fix-result">
            <CheckCircle className="h-4 w-4 text-success-soft-foreground shrink-0" />
            <span>
              {tNode("factory-setup.doneContainersRePosted", {
                count: Number(ocFixResult.fixed),
                fixed: ocFixResult.fixed,
              })}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FixOtherChargesCurrencyCardHeader() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <DollarSign className="h-5 w-5 text-muted-foreground" />
        {t("factory-setup.fixOtherChargesCurrency")}
      </CardTitle>
      <CardDescription>{t("factory-setup.ifOtherChargesWere")}</CardDescription>
    </CardHeader>
  );
}

interface PreviewRow {
  container: { containerNumber: string; charges: readonly unknown[] };
  charge: { description: string; amount: string; currencyCode: string };
  chargeIndex: number;
}

function previewColumns(): DataTableColumn<PreviewRow>[] {
  return [
    {
      id: "container",
      header: factorySetupText("factory-setup.container"),
      className: "font-medium align-top",
      cell: (row) => row.container.containerNumber,
      rowSpan: (row) => (row.chargeIndex === 0 ? row.container.charges.length : 0),
    },
    {
      id: "description",
      header: factorySetupText("factory-setup.description2"),
      className: "text-muted-foreground",
      cell: (row) => row.charge.description,
    },
    {
      id: "amount",
      header: factorySetupText("factory-setup.amount"),
      numeric: true,
      className: "font-mono",
      cell: (row) =>
        formatNumber(parseFloat(row.charge.amount), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },
    {
      id: "current",
      header: factorySetupText("factory-setup.currentCurrency"),
      align: "center",
      cell: (row) => (
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-destructive-soft text-destructive-soft-foreground">
          {row.charge.currencyCode}
        </span>
      ),
    },
    {
      id: "next",
      header: factorySetupText("factory-setup.willBecome"),
      align: "center",
      cell: () => (
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-success-soft text-success-soft-foreground">
          USD
        </span>
      ),
    },
  ];
}
