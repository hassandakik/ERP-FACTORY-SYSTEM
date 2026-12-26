// Extracted from ./PropertiesIntercompanyPOImport.tsx to keep that module under the source-size cap.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePropertiesIntercompanyPOImportState } from "./usePropertiesIntercompanyPOImportState";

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
  const companySuppliers = (setup?.suppliers ?? []).filter((supplier) => supplier.companyId === companyId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload Purchase Order Excel File</CardTitle>
        <CardDescription>
          Three-step process: Parse → Review → Import. Need help? Download the template above to see the required
          format.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="properties-po-file">Step 1: Select &amp; Parse Excel File (.xlsx)</Label>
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
                "Parsing..."
              ) : (
                <>
                  <FileSpreadsheet className="me-2 h-4 w-4" />
                  Parse
                </>
              )}
            </Button>
          </div>
          {file && <p className="text-sm text-muted-foreground">Selected: {file.name}</p>}
          {setup && setup.destinations.length === 0 && (
            <p role="alert" className="text-sm text-destructive">
              {copy.noDestinations}
              <ErrorHelpButton />
            </p>
          )}
        </div>

        <div className="space-y-4">
          <Label>Step 2: Configure Import Details</Label>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="properties-po-supplier">Supplier *</Label>
              <select
                id="properties-po-supplier"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={supplierId}
                disabled={importMutation.isPending}
                onChange={(event) => setSupplierId(event.target.value)}
                data-testid="select-supplier"
              >
                <option value="">Select supplier</option>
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
              <Label htmlFor="properties-po-default">Destination *</Label>
              <select
                id="properties-po-default"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={defaultDestinationId}
                disabled={importMutation.isPending}
                onChange={(event) => changeDefault(event.target.value)}
                data-testid="select-default-erp-destination"
              >
                <option value="">Select destination</option>
                {(setup?.destinations ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="properties-po-date">Import Date</Label>
              <Input
                id="properties-po-date"
                type="date"
                value={importDate}
                disabled={importMutation.isPending}
                onChange={(event) => setImportDate(event.target.value)}
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
