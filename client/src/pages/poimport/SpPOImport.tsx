import type { UseMutationResult } from "@tanstack/react-query";
import type { Validation } from "./SpPOImportSpPost";
import type { SpExcelImportContainer } from "../../../../shared/spContainerExcelImport";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle, Download, Upload, XCircle } from "lucide-react";
import { isDiscountOrNegativeLine, money } from "./SpPOImportSpPost";
import { useSpPOImportData } from "./useSpPOImportData";
import { SpPOImportUploadForm } from "./SpPOImportUploadForm";

/** ERP-style three-step import for Supplier Payable companies.
 * The write stays on /api/sp/containers; it does not create an ERP PO or an ERP voucher.
 */
export default function SpPOImport() {
  const spPOImportData = useSpPOImportData();
  const {
    navigate,
    copy,
    file,
    setFile,
    setParseKey,
    setParsedCompanyId,
    parsed,
    setParsed,
    selectedIndex,
    supplierId,
    setSupplierId,
    containerNumber,
    setContainerNumber,
    invoiceNumber,
    setInvoiceNumber,
    invoiceDate,
    setInvoiceDate,
    validation,
    suppliers,
    suppliersLoading,
    selected,
    freshStartOtw,
    companyMatches,
    invalidateValidation,
    selectContainer,
    payload,
    parseMutation,
    validateMutation,
    importMutation,
  } = spPOImportData;

  const canValidate =
    canValidateImport(selected, freshStartOtw, supplierId, containerNumber, invoiceNumber) &&
    !!invoiceDate &&
    companyMatches &&
    !validateMutation.isPending;
  const canImport = resolveImportActions(canValidate, validation, importMutation);

  return (
    <div className="space-y-4">
      <PageHeader title={copy.pageHeading}>
        <Button variant="outline" asChild>
          <a href="/api/po-import/template" download="po-import-template.xlsx">
            <Download className="h-4 w-4 me-2" /> {copy.downloadTemplate}
          </a>
        </Button>
      </PageHeader>
      <SpPOImportUploadForm
        copy={copy}
        parseMutation={parseMutation}
        importMutation={importMutation}
        setFile={setFile}
        setParseKey={setParseKey}
        setParsed={setParsed}
        setParsedCompanyId={setParsedCompanyId}
        invalidateValidation={invalidateValidation}
        file={file}
        parsed={parsed}
        selectedIndex={selectedIndex}
        selectContainer={selectContainer}
        freshStartOtw={freshStartOtw}
        supplierId={supplierId}
        setSupplierId={setSupplierId}
        suppliersLoading={suppliersLoading}
        suppliers={suppliers}
        selected={selected}
        containerNumber={containerNumber}
        setContainerNumber={setContainerNumber}
        invoiceDate={invoiceDate}
        setInvoiceDate={setInvoiceDate}
        invoiceNumber={invoiceNumber}
        setInvoiceNumber={setInvoiceNumber}
        companyMatches={companyMatches}
      />
      {selected && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.previewHeading}</CardTitle>
            <CardDescription>{copy.previewDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {validation && (
              <div
                className={
                  validation.errors.length ? "rounded-md border border-destructive p-3" : "rounded-md border p-3"
                }
              >
                <div className="flex items-center gap-2 font-semibold">
                  {validation.errors.length ? (
                    <XCircle className="h-4 w-4 text-destructive" />
                  ) : (
                    <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
                  )}
                  {validation.errors.length ? copy.validationErrors : copy.validationPassed}
                </div>
                {validation.errors.map((e, i) => (
                  <p key={i} className="text-sm text-destructive">
                    {e}
                  </p>
                ))}
                {validation.warnings.map((w, i) => (
                  <p key={i} className="text-sm text-warning-soft-foreground">
                    {w}
                  </p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-4 text-sm">
              <span>
                {copy.container} <strong>{selected.containerNumber}</strong>
              </span>
              <span>
                {selected.itemsCount} {copy.items}
              </span>
              <span>
                {selected.poNumbers.length} {copy.poCount}
              </span>
            </div>
            <div className="rounded-md border overflow-x-auto">
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead>{copy.poNumber}</TableHead>
                    <TableHead>{copy.itemName}</TableHead>
                    <TableHead className="text-end">{copy.quantity}</TableHead>
                    <TableHead className="text-end">{copy.rate}</TableHead>
                    <TableHead className="text-end">{copy.lineTotal}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selected.lines.map((line, index) => (
                    <TableRow
                      key={index}
                      className={isDiscountOrNegativeLine(line) ? "text-destructive-soft-foreground" : undefined}
                    >
                      <TableCell>{line.poNumber}</TableCell>
                      <TableCell>{line.description}</TableCell>
                      <TableCell className="text-end">{line.qty}</TableCell>
                      <TableCell className="text-end">{money(line.unitRateUsd)}</TableCell>
                      <TableCell className="text-end">{money(line.lineTotal)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-md bg-muted p-4">
              <div>
                <p className="text-xs text-muted-foreground">{copy.itemsTotal}</p>
                <p className="font-semibold">{money(selected.itemsTotal)}</p>
              </div>
              {selected.charges.freight !== 0 && (
                <div className={selected.charges.freight < 0 ? "text-destructive-soft-foreground" : undefined}>
                  <p className="text-xs">{copy.freight}</p>
                  <p>{money(selected.charges.freight)}</p>
                </div>
              )}
              {selected.charges.surcharge !== 0 && (
                <div className={selected.charges.surcharge < 0 ? "text-destructive-soft-foreground" : undefined}>
                  <p className="text-xs">{copy.surcharge}</p>
                  <p>{money(selected.charges.surcharge)}</p>
                </div>
              )}
              {selected.charges.fumigation !== 0 && (
                <div className={selected.charges.fumigation < 0 ? "text-destructive-soft-foreground" : undefined}>
                  <p className="text-xs">{copy.fumigation}</p>
                  <p>{money(selected.charges.fumigation)}</p>
                </div>
              )}
              {selected.charges.documentCharges !== 0 && (
                <div className={selected.charges.documentCharges < 0 ? "text-destructive-soft-foreground" : undefined}>
                  <p className="text-xs">{copy.documents}</p>
                  <p>{money(selected.charges.documentCharges)}</p>
                </div>
              )}
              {selected.charges.discount !== 0 && (
                <div className="text-destructive-soft-foreground">
                  <p className="text-xs">{copy.discount}</p>
                  <p>{money(-Math.abs(selected.charges.discount))}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground">{copy.grandTotal}</p>
                <p className="text-xl font-bold">{money(selected.grandTotal)}</p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => navigate("/containers")}>
                {copy.cancel}
              </Button>
              <Button
                data-testid="button-validate"
                onClick={() => validateMutation.mutate(payload())}
                disabled={!canValidate}
              >
                {validateMutation.isPending ? copy.validating : copy.validate}
              </Button>
              <Button data-testid="button-import" onClick={() => importMutation.mutate()} disabled={!canImport}>
                <Upload className="h-4 w-4 me-2" />
                {importMutation.isPending ? copy.importing : copy.import}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function resolveImportActions(
  canValidate: boolean,
  validation: Validation | null,
  importMutation: UseMutationResult<{ id?: number; container?: { id: number } }, Error, void, unknown>
) {
  const canImport = canValidate && validation !== null && validation.errors.length === 0 && !importMutation.isPending;
  return canImport;
}

function canValidateImport(
  selected: SpExcelImportContainer | null,
  freshStartOtw: boolean,
  supplierId: string,
  containerNumber: string,
  invoiceNumber: string
) {
  return !!selected && (freshStartOtw || !!supplierId) && !!containerNumber.trim() && !!invoiceNumber.trim();
}
