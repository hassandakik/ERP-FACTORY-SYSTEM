// Extracted from ./FactorySettingsAdminTools.tsx to keep that module under the source-size cap.
import { voidAsync } from "@/lib/voidAsync";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";

import { CheckCircle, Download, Loader2, Search, Upload } from "lucide-react";
import { useFactorySettingsAdminToolsState } from "./useFactorySettingsAdminToolsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/** The upload accepts .xlsx and .csv, so the template must be one of them. */
async function downloadBaleTemplate() {
  const { ExcelJS, writeFile } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Bales").addRows([
    ["ITEM BARCODE", "QUANTITY", "PRODUCTION DATE"],
    ["HMD11298", 1, "2/11/2026"],
  ]);
  await writeFile(workbook, "bale_import_template.xlsx");
}

export function FactorySettingsAdminToolsCardSection({
  baleFileInputRef,
  baleImportFile,
  baleImportLocationId,
  baleImportMutation,
  baleImportResult,
  baleValidateMutation,
  baleValidationResult,
  locations,
  setBaleImportFile,
  setBaleImportLocationId,
  setBaleImportResult,
  setBaleValidationResult,
}: Pick<
  ReturnType<typeof useFactorySettingsAdminToolsState>,
  | "baleFileInputRef"
  | "baleImportFile"
  | "baleImportLocationId"
  | "baleImportMutation"
  | "baleImportResult"
  | "baleValidateMutation"
  | "baleValidationResult"
  | "locations"
  | "setBaleImportFile"
  | "setBaleImportLocationId"
  | "setBaleImportResult"
  | "setBaleValidationResult"
>) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const renderLoader2 = (activeBaleValidationResult: NonNullable<typeof baleValidationResult>) => (
    <div className="flex items-center gap-3 flex-wrap pt-2">
      <Button
        onClick={() => baleImportFile && baleImportMutation.mutate(baleImportFile)}
        disabled={!baleImportFile || baleImportMutation.isPending || !baleImportLocationId}
        data-testid="button-finalize-import-bales"
      >
        {baleImportMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin me-2" />
        ) : (
          <Upload className="h-4 w-4 me-2" />
        )}
        {baleImportMutation.isPending
          ? t("factory-setup.importing")
          : t("factory-setup.finalizeImportBales", { totalBales: String(activeBaleValidationResult.totalBales) })}
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          setBaleValidationResult(null);
          setBaleImportFile(null);
          if (baleFileInputRef.current) baleFileInputRef.current.value = "";
        }}
        data-testid="button-cancel-import"
      >
        {t("factory-setup.cancel")}
      </Button>
      {!baleImportLocationId && (
        <span className="text-xs text-destructive">{t("factory-setup.pleaseSelectALocation")}</span>
      )}
    </div>
  );
  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Upload className="h-5 w-5 text-muted-foreground" />
          <CardTitle data-testid="text-section-bale-import">{t("factory-setup.importHistoricalBales")}</CardTitle>
        </div>
        <CardDescription>{t("factory-setup.uploadAnExcelFile2")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-sm text-muted-foreground space-y-1">
          <p>{t("factory-setup.yourExcelFileShould")}</p>
          <ul className="list-disc list-inside ms-2 space-y-0.5">
            <li>
              <span className="font-mono text-xs">{t("factory-setup.itemBarcode")}</span>{" "}
              {t("factory-setup.requiredArticleCodeTo")}
            </li>
            <li>
              <span className="font-mono text-xs">{t("factory-setup.quantity")}</span>{" "}
              {t("factory-setup.numberOfBalesTo")}
            </li>
            <li>
              <span className="font-mono text-xs">{t("factory-setup.productionDate2")}</span>{" "}
              {t("factory-setup.dateTheBalesWere")}
            </li>
          </ul>
          <p className="mt-2 text-xs">{t("factory-setup.productsMustAlreadyExist")}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="bale-import-location">{t("factory-setup.locationWarehouse")}</Label>
          <Select value={baleImportLocationId} onValueChange={setBaleImportLocationId}>
            <SelectTrigger className="w-64" id="bale-import-location" data-testid="select-bale-import-location">
              <SelectValue placeholder={t("factory-setup.selectLocation")} />
            </SelectTrigger>
            <SelectContent>
              {locations?.map((location) => (
                <SelectItem key={location.id} value={String(location.id)}>
                  {location.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            variant="outline"
            onClick={voidAsync(downloadBaleTemplate)}
            data-testid="button-download-bale-template"
          >
            <Download className="h-4 w-4 me-2" />
            {t("factory-setup.downloadTemplate")}
          </Button>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <input
            ref={baleFileInputRef}
            type="file"
            accept=".xlsx,.csv"
            onChange={(event) => {
              setBaleImportFile(event.target.files?.[0] || null);
              setBaleImportResult(null);
              setBaleValidationResult(null);
            }}
            className="text-sm file:me-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
            aria-label={t("factory-setup.importHistoricalBales")}
            data-testid="input-bale-import-file"
          />
          <Button
            onClick={() => baleImportFile && baleValidateMutation.mutate(baleImportFile)}
            disabled={!baleImportFile || baleValidateMutation.isPending}
            data-testid="button-validate-bales"
          >
            {baleValidateMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin me-2" />
            ) : (
              <Search className="h-4 w-4 me-2" />
            )}
            {baleValidateMutation.isPending ? t("factory-setup.validating") : t("factory-setup.validate")}
          </Button>
        </div>

        {baleValidationResult && (
          <div className="space-y-3">
            <div className="flex items-center gap-4 flex-wrap p-3 rounded-md bg-muted text-sm">
              <span>
                {tNode("factory-setup.totalRows", { totalRows: <strong>{baleValidationResult.totalRows}</strong> })}
              </span>
              <span>
                {tNode("factory-setup.valid", {
                  count: (
                    <strong className="text-success-soft-foreground">{baleValidationResult.validRows.length}</strong>
                  ),
                })}
              </span>
              <span>
                {tNode("factory-setup.skipped", {
                  count: (
                    <strong className={baleValidationResult.skippedRows.length > 0 ? "text-destructive" : ""}>
                      {baleValidationResult.skippedRows.length}
                    </strong>
                  ),
                })}
              </span>
              <span>
                {tNode("factory-setup.balesToCreate", {
                  totalBales: <strong>{baleValidationResult.totalBales}</strong>,
                })}
              </span>
              <span>
                {tNode("factory-setup.totalWeight", {
                  strong: (
                    <strong>
                      {tNode("factory-setup.kg2", { totalWeight: baleValidationResult.totalWeight.toFixed(1) })}
                    </strong>
                  ),
                })}
              </span>
            </div>

            {baleValidationResult.validRows.length > 0 && (
              <DataTable
                columns={[
                  {
                    id: "row",
                    header: t("factory-setup.row"),
                    headerClassName: "w-12",
                    className: "text-muted-foreground text-xs",
                    cell: (row) => row.rowIndex,
                  },
                  {
                    id: "articleCode",
                    header: t("factory-setup.articleCode2"),
                    className: "font-mono text-xs",
                    cell: (row) => row.articleCode,
                  },
                  { id: "productName", header: t("factory-setup.productName"), cell: (row) => row.productName },
                  { id: "qty", header: t("factory-setup.qty"), align: "end", cell: (row) => row.quantity },
                  { id: "weightKg", header: t("factory-setup.weightKg"), align: "end", cell: (row) => row.weight },
                  {
                    id: "productionDate",
                    header: t("factory-setup.productionDate"),
                    cell: (row) => row.productionDate,
                  },
                ]}
                rows={baleValidationResult.validRows}
                rowKey={(_row, index) => index}
                maxHeight="16rem"
              />
            )}

            {baleValidationResult.skippedRows.length > 0 && (
              <div className="text-xs p-3 rounded-md border border-destructive/30 space-y-1">
                <p className="font-medium text-destructive text-sm">{t("factory-setup.skippedRows")}</p>
                {baleValidationResult.skippedRows.map((row, index) => (
                  <p key={index} className="text-muted-foreground">
                    {tNode("factory-setup.row2", {
                      rowIndex: row.rowIndex,
                      value: row.articleCode ? `"${row.articleCode}"` : t("factory-setup.empty"),
                      reason: row.reason,
                    })}
                  </p>
                ))}
              </div>
            )}
            {baleValidationResult.validRows.length > 0 && renderLoader2(baleValidationResult)}
          </div>
        )}

        {baleImportResult && <BaleSCreatedWithSection baleImportResult={baleImportResult} />}
      </CardContent>
    </Card>
  );
}

function BaleSCreatedWithSection({
  baleImportResult,
}: {
  baleImportResult: { totalBalesCreated: number; skippedRows: number; skippedDetails: string[] };
}) {
  const { tNode, t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 p-3 rounded-md bg-muted text-sm" data-testid="text-bale-import-result">
        <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
        <span>
          {tNode("factory-setup.baleSCreatedWith", {
            totalBalesCreated: baleImportResult.totalBalesCreated,
            value:
              baleImportResult.skippedRows > 0
                ? ` ${t("factory-setup.rowSSkipped", { skippedRows: String(baleImportResult.skippedRows) })}`
                : "",
          })}
        </span>
      </div>
      {baleImportResult.skippedDetails.length > 0 && (
        <div className="text-xs text-muted-foreground p-2 rounded-md border space-y-0.5">
          <p className="font-medium">{t("factory-setup.skippedRows")}</p>
          {baleImportResult.skippedDetails.map((detail, index) => (
            <p key={index}>{detail}</p>
          ))}
        </div>
      )}
    </div>
  );
}
