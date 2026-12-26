import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";

import { ArrowRight, CheckCircle, FileSpreadsheet, Loader2, Search, Upload, Wrench } from "lucide-react";
import { ImportBalesTab } from "../bale-stock-entry/ImportBalesTab";
import { LEGACY_FACTORY_RENAME_DEFAULTS } from "@shared/factoryUiDefaults";
import { useFactorySettingsAdminToolsState, type Props } from "./useFactorySettingsAdminToolsState";
import { FactorySettingsAdminToolsCardSection } from "./FactorySettingsAdminToolsCardSection";
import { FactorySettingsAdminToolsCardFixOcCurrency } from "./FactorySettingsAdminToolsCardFixOcCurrency";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function FactorySettingsAdminTools(props: Props) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const {
    applyMutation,
    baleFileInputRef,
    baleImportFile,
    baleImportLocationId,
    baleImportMutation,
    baleImportResult,
    baleValidateMutation,
    baleValidationResult,
    codePrefix,
    excelFile,
    excelResult,
    excelUploadMutation,
    fileInputRef,
    findStr,
    isDeveloper,
    locations,
    ocFixMutation,
    ocFixResult,
    ocPreview,
    ocPreviewMutation,
    previewMutation,
    renamePreview,
    replaceStr,
    setBaleImportFile,
    setBaleImportLocationId,
    setBaleImportResult,
    setBaleValidationResult,
    setCodePrefix,
    setExcelFile,
    setExcelResult,
    setFindStr,
    setRenamePreview,
    setReplaceStr,
  } = useFactorySettingsAdminToolsState(props);

  return (
    <>
      <Card className="md:col-span-2">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-muted-foreground" />
            <CardTitle data-testid="text-section-data-cleanup">{t("factory-setup.dataCleanup")}</CardTitle>
          </div>
          <CardDescription>{t("factory-setup.findProductsByCode")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="codePrefix">{t("factory-setup.codePrefix")}</Label>
              <Input
                id="codePrefix"
                value={codePrefix}
                onChange={(event) => {
                  setCodePrefix(event.target.value);
                  setRenamePreview(null);
                }}
                placeholder={LEGACY_FACTORY_RENAME_DEFAULTS.codePrefix}
                data-testid="input-code-prefix"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="findStr">{t("factory-setup.findInName")}</Label>
              <Input
                id="findStr"
                value={findStr}
                onChange={(event) => {
                  setFindStr(event.target.value);
                  setRenamePreview(null);
                }}
                placeholder="e.g. -"
                data-testid="input-find-str"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="replaceStr">{t("factory-setup.replaceWith")}</Label>
              <Input
                id="replaceStr"
                value={replaceStr}
                onChange={(event) => {
                  setReplaceStr(event.target.value);
                  setRenamePreview(null);
                }}
                placeholder={t("factory-setup.eGSpace")}
                data-testid="input-replace-str"
              />
            </div>
          </div>
          <Button
            onClick={() => previewMutation.mutate()}
            disabled={previewMutation.isPending || !codePrefix.trim() || !findStr}
            data-testid="button-preview-rename"
          >
            {previewMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin me-2" />
            ) : (
              <Search className="h-4 w-4 me-2" />
            )}
            {t("factory-setup.previewChanges")}
          </Button>

          {renamePreview && renamePreview.length > 0 && (
            <div className="space-y-3">
              <div className="text-sm text-muted-foreground">
                {tNode("factory-setup.productSWillBe", { count: renamePreview.length })}
              </div>
              <DataTable
                columns={[
                  {
                    id: "code",
                    header: t("factory-setup.code"),
                    className: "font-mono text-xs",
                    cell: (item) => item.code,
                  },
                  { id: "currentName", header: t("factory-setup.currentName"), cell: (item) => item.currentName },
                  {
                    id: "column3",
                    header: "",
                    headerClassName: "w-8",
                    phone: "hidden",
                    cell: () => <ArrowRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />,
                  },
                  {
                    id: "newName",
                    header: t("factory-setup.newName"),
                    className: "font-medium",
                    cell: (item) => item.newName,
                  },
                ]}
                rows={renamePreview}
                rowKey={(item) => item.id}
                rowProps={(item) => ({ "data-testid": `row-rename-${item.id}` })}
                maxHeight="20rem"
              />
              <Button
                onClick={() => applyMutation.mutate(renamePreview)}
                disabled={applyMutation.isPending}
                data-testid="button-apply-rename"
              >
                {applyMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin me-2" />
                ) : (
                  <CheckCircle className="h-4 w-4 me-2" />
                )}
                {tNode("factory-setup.applyRenameS", { count: renamePreview.length })}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="card-product-import" className="md:col-span-2">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-muted-foreground" />
            <CardTitle data-testid="text-section-excel-import">{t("factory-setup.excelProductImport")}</CardTitle>
          </div>
          <CardDescription>{t("factory-setup.uploadAnExcelFile")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <WorkerImportHelp />
          <div className="flex items-center gap-3 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              onChange={(event) => {
                setExcelFile(event.target.files?.[0] || null);
                setExcelResult(null);
              }}
              className="text-sm file:me-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
              aria-label={t("factory-setup.excelProductImport")}
              data-testid="input-excel-file"
            />
            <Button
              onClick={() => excelFile && excelUploadMutation.mutate(excelFile)}
              disabled={!excelFile || excelUploadMutation.isPending}
              data-testid="button-upload-excel"
            >
              {excelUploadMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin me-2" />
              ) : (
                <Upload className="h-4 w-4 me-2" />
              )}
              {excelUploadMutation.isPending ? t("factory-setup.importing") : t("factory-setup.import")}
            </Button>
          </div>
          {excelResult && (
            <div className="flex items-center gap-2 p-3 rounded-md bg-muted text-sm" data-testid="text-excel-result">
              <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
              <span>
                {tNode("factory-setup.productSUpdatedNew", {
                  updated: excelResult.updated,
                  created: excelResult.created,
                  value:
                    excelResult.categoriesCreated > 0
                      ? t("factory-setup.newCategoryIes", { categoriesCreated: String(excelResult.categoriesCreated) })
                      : "",
                })}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      <FactorySettingsAdminToolsCardSection
        baleFileInputRef={baleFileInputRef}
        baleImportFile={baleImportFile}
        baleImportLocationId={baleImportLocationId}
        baleImportMutation={baleImportMutation}
        baleImportResult={baleImportResult}
        baleValidateMutation={baleValidateMutation}
        baleValidationResult={baleValidationResult}
        locations={locations}
        setBaleImportFile={setBaleImportFile}
        setBaleImportLocationId={setBaleImportLocationId}
        setBaleImportResult={setBaleImportResult}
        setBaleValidationResult={setBaleValidationResult}
      />

      {isDeveloper && (
        <FactorySettingsAdminToolsCardFixOcCurrency
          ocFixMutation={ocFixMutation}
          ocFixResult={ocFixResult}
          ocPreview={ocPreview}
          ocPreviewMutation={ocPreviewMutation}
        />
      )}

      <ImportBalesCard />
    </>
  );
}

function ImportBalesCard() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
          {t("factory-setup.importBales")}
        </CardTitle>
        <CardDescription>{t("factory-setup.bulkImportBalesFrom")}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <ImportBalesTab />
      </CardContent>
    </Card>
  );
}

function WorkerImportHelp() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="text-sm text-muted-foreground space-y-1">
      <p>{t("factory-setup.yourExcelFileShould")}</p>
      <ul className="list-disc list-inside ms-2 space-y-0.5">
        <li>
          <span className="font-mono text-xs">articleCode</span> {t("factory-setup.requiredMatchesExistingProduct")}
        </li>
        <li>
          <span className="font-mono text-xs">name</span> {t("factory-setup.newProductName")}
        </li>
        <li>
          <span className="font-mono text-xs">weightPerBaleKg</span> {t("factory-setup.weightPerBaleIn")}
        </li>
        <li>
          <span className="font-mono text-xs">category</span> {t("factory-setup.productCategoryAutoCreated")}
        </li>
        <li>
          <span className="font-mono text-xs">description</span> {t("factory-setup.productDescriptionOptional")}
        </li>
      </ul>
    </div>
  );
}
