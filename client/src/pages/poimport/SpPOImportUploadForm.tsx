// Extracted from ./SpPOImport.tsx
import { FileDropField } from "@/components/ui/file-drop-field";
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LabelledInput } from "@/components/ui/labelled-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileSpreadsheet } from "lucide-react";
import { requestId } from "./SpPOImportSpPost";
import type { useSpPOImportData } from "./useSpPOImportData";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ParsedFile } from "@/pages/poimport/SpPOImportSpPost";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { SpExcelImportContainer } from "@shared/spContainerExcelImport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** Suppliers to choose from. */
function SupplierOptions({ suppliers }: { suppliers: ReturnType<typeof useSpPOImportData>["suppliers"] }) {
  return (
    <SelectContent>
      {suppliers.map((s) => (
        <SelectItem key={s.id} value={String(s.id)}>
          {s.legalName}
        </SelectItem>
      ))}
    </SelectContent>
  );
}

export function SpPOImportUploadForm({
  copy,
  parseMutation,
  importMutation,
  setFile,
  setParseKey,
  setParsed,
  setParsedCompanyId,
  invalidateValidation,
  file,
  parsed,
  selectedIndex,
  selectContainer,
  freshStartOtw,
  supplierId,
  setSupplierId,
  suppliersLoading,
  suppliers,
  selected,
  containerNumber,
  setContainerNumber,
  invoiceDate,
  setInvoiceDate,
  invoiceNumber,
  setInvoiceNumber,
  companyMatches,
}: {
  copy: ReturnType<typeof useSpPOImportData>["copy"];
  parseMutation: UseMutationResult<ParsedFile, ClientErrorLike, void, unknown>;
  importMutation: UseMutationResult<{ id?: number; container?: { id: number } }, ClientErrorLike, void, unknown>;
  setFile: Dispatch<SetStateAction<File | null>>;
  setParseKey: Dispatch<SetStateAction<`${string}-${string}-${string}-${string}-${string}`>>;
  setParsed: Dispatch<SetStateAction<ParsedFile | null>>;
  setParsedCompanyId: Dispatch<SetStateAction<number | null>>;
  invalidateValidation: () => void;
  file: File | null;
  parsed: ParsedFile | null;
  selectedIndex: number;
  selectContainer: (index: number, containers: SpExcelImportContainer[]) => void;
  freshStartOtw: boolean;
  supplierId: string;
  setSupplierId: Dispatch<SetStateAction<string>>;
  suppliersLoading: boolean;
  suppliers: ReturnType<typeof useSpPOImportData>["suppliers"];
  selected: SpExcelImportContainer | null;
  containerNumber: string;
  setContainerNumber: Dispatch<SetStateAction<string>>;
  invoiceDate: string;
  setInvoiceDate: Dispatch<SetStateAction<string>>;
  invoiceNumber: string;
  setInvoiceNumber: Dispatch<SetStateAction<string>>;
  companyMatches: boolean;
}) {
  const { tNode } = useModuleTranslation(poimportCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.uploadHeading}</CardTitle>
        <CardDescription>{copy.instructions}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Label htmlFor="sp-po-file">{copy.stepOne}</Label>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <FileDropField
            id="sp-po-file"
            selected={file?.name}
            disabled={parseMutation.isPending || importMutation.isPending}
            accept=".xlsx,.xls"
            data-testid="input-file-upload"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              // Reset the picker for reselecting the same Excel file in Safari.
              event.currentTarget.value = "";
              setParseKey(requestId());
              setParsed(null);
              setParsedCompanyId(null);
              invalidateValidation();
            }}
          />
          <Button
            data-testid="button-parse"
            disabled={!file || parseMutation.isPending}
            onClick={() => parseMutation.mutate()}
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {parseMutation.isPending ? copy.parsing : copy.parse}
          </Button>
        </div>
        {parsed && (
          <div className="space-y-3">
            <Label>{copy.stepTwo}</Label>
            {parsed.containers.length > 1 && (
              <div className="space-y-2">
                <Label>{copy.fromFile}</Label>
                <Select
                  value={String(selectedIndex)}
                  onValueChange={(value) => selectContainer(Number(value), parsed.containers)}
                >
                  <SelectTrigger aria-label={copy.fromFile} data-testid="select-sp-excel-container">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {parsed.containers.map((c, index) => (
                      <SelectItem key={index} value={String(index)}>
                        {tNode("poimport.items2", {
                          containerNumber: c.containerNumber || copy.unnamed,
                          itemsCount: c.itemsCount,
                        })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {freshStartOtw ? (
                <div className="space-y-2" data-testid="fresh-start-otw-source">
                  <Label>{copy.source}</Label>
                  <p className="font-medium">{copy.freshStartOtw}</p>
                  <p className="text-xs text-muted-foreground">{copy.freshStartOtwHint}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>{copy.supplier}</Label>
                  <Select
                    value={supplierId}
                    onValueChange={(v) => {
                      setSupplierId(v);
                      invalidateValidation();
                    }}
                  >
                    <SelectTrigger aria-label={copy.supplier} data-testid="select-supplier">
                      <SelectValue placeholder={suppliersLoading ? copy.supplierLoading : copy.supplierSelect} />
                    </SelectTrigger>
                    <SupplierOptions suppliers={suppliers} />
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {copy.supplierHelp}
                    {selected?.supplierCode ? (
                      <span className="block">
                        {copy.supplierCodeHint} <strong>{selected.supplierCode}</strong>
                      </span>
                    ) : null}
                  </p>
                  {!suppliersLoading && suppliers.length === 0 && (
                    <p className="text-xs text-warning-soft-foreground">{copy.supplierEmpty}</p>
                  )}
                </div>
              )}
              <LabelledInput
                label={copy.containerNumber}
                value={containerNumber}
                onChange={(e) => {
                  setContainerNumber(e.target.value);
                  invalidateValidation();
                }}
                data-testid="input-container-number"
              />
              <LabelledInput
                label={copy.invoiceDate}
                type="date"
                value={invoiceDate}
                onChange={(e) => {
                  setInvoiceDate(e.target.value);
                  invalidateValidation();
                }}
                data-testid="input-import-date"
              />
              <LabelledInput
                label={copy.invoiceNumber}
                value={invoiceNumber}
                onChange={(e) => {
                  setInvoiceNumber(e.target.value);
                  invalidateValidation();
                }}
                data-testid="input-invoice-number"
              />
            </div>
            {!companyMatches && <p className="text-sm text-destructive">{copy.companyChanged}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
