// Extracted from ./PropertiesIntercompanyPOImport.tsx to keep that module under the source-size cap.
import { ErrorText } from "@/components/error-help/ErrorText";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePropertiesIntercompanyPOImportState } from "./usePropertiesIntercompanyPOImportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function PropertiesIntercompanyPOImportCardSection({
  changeDefault,
  changeFile,
  companyId,
  copy,
  defaultDestinationId,
  file,
  fileInputVersion,
  importDate,
  importMutation,
  navigate,
  previewMutation,
  setImportDate,
  setSupplierId,
  setup,
  supplierId,
}: Pick<
  ReturnType<typeof usePropertiesIntercompanyPOImportState>,
  | "changeDefault"
  | "changeFile"
  | "companyId"
  | "copy"
  | "defaultDestinationId"
  | "file"
  | "fileInputVersion"
  | "importDate"
  | "importMutation"
  | "navigate"
  | "previewMutation"
  | "setImportDate"
  | "setSupplierId"
  | "setup"
  | "supplierId"
>) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const companySuppliers = (setup?.suppliers ?? []).filter((supplier) => supplier.companyId === companyId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("poimport.uploadPurchaseOrderExcel")}</CardTitle>
        <CardDescription>{t("poimport.threeStepProcessParse2")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="properties-po-file">{t("poimport.step1SelectParse")}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="properties-po-file"
              key={`${companyId}:${fileInputVersion}`}
              type="file"
              accept=".xlsx"
              data-testid="input-file-upload"
              disabled={importMutation.isPending}
              onChange={(event) => changeFile(event.target.files?.[0] ?? null)}
            />
            <Button
              type="button"
              disabled={!file || previewMutation.isPending || importMutation.isPending || !setup?.destinations.length}
              onClick={() => file && previewMutation.mutate({ selectedFile: file, requestedCompanyId: companyId })}
              data-testid="button-parse"
            >
              {previewMutation.isPending ? (
                t("poimport.parsing")
              ) : (
                <>
                  <FileSpreadsheet className="me-2 h-4 w-4" />
                  {t("poimport.parse")}
                </>
              )}
            </Button>
          </div>
          {file && <p className="text-sm text-muted-foreground">{tNode("poimport.selected", { name: file.name })}</p>}
          {setup && setup.destinations.length === 0 && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {copy.noDestinations}
            </ErrorText>
          )}
        </div>

        <div className="space-y-4">
          <Label>{t("poimport.step2ConfigureImport")}</Label>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="properties-po-supplier">{t("poimport.supplier")}</Label>
              <select
                id="properties-po-supplier"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={supplierId}
                disabled={importMutation.isPending}
                onChange={(event) => setSupplierId(event.target.value)}
                data-testid="select-supplier"
              >
                <option value="">{t("poimport.selectSupplier")}</option>
                {companySuppliers.map((supplier) => (
                  <option value={supplier.id} key={supplier.id}>
                    {supplier.legalName}
                  </option>
                ))}
              </select>
              {setup && companySuppliers.length === 0 && (
                <p className="text-xs text-destructive">
                  {copy.noSuppliers}{" "}
                  <button type="button" className="underline" onClick={() => navigate("/properties/suppliers")}>
                    {copy.supplierLink}
                  </button>
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="properties-po-default">{t("poimport.destination2")}</Label>
              <select
                id="properties-po-default"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={defaultDestinationId}
                disabled={importMutation.isPending}
                onChange={(event) => changeDefault(event.target.value)}
                data-testid="select-default-erp-destination"
              >
                <option value="">{t("poimport.selectDestination")}</option>
                {(setup?.destinations ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            <ImportDateField importDate={importDate} importMutation={importMutation} setImportDate={setImportDate} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ImportDateField({
  importDate,
  importMutation,
  setImportDate,
}: {
  importDate: string;
  importMutation: { isPending: boolean };
  setImportDate: (value: string) => void;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2">
      <Label htmlFor="properties-po-date">{t("poimport.importDate")}</Label>
      <Input
        id="properties-po-date"
        type="date"
        value={importDate}
        disabled={importMutation.isPending}
        onChange={(event) => setImportDate(event.target.value)}
      />
    </div>
  );
}
