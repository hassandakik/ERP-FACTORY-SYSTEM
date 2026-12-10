import { Download, PackageCheck, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updatePropertiesContainerDestination } from "./propertiesDestinationSelections";
import { usePropertiesIntercompanyPOImportState } from "./usePropertiesIntercompanyPOImportState";
import { PropertiesIntercompanyPOImportCardSection } from "./PropertiesIntercompanyPOImportCardSection";
import { ExistingPoReviewPanel } from "./ExistingPoReviewPanel";
const currency = (amount: number | string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount));

export default function PropertiesIntercompanyPOImport() {
  const {
    canConfigureTrading,
    changeDefault,
    changeFile,
    companyId,
    copy,
    currentStockReview,
    defaultDestinationId,
    destinations,
    file,
    fileInputVersion,
    importDate,
    importMutation,
    navigate,
    outcome,
    preview,
    previewCompanyId,
    previewMutation,
    readyToPost,
    setDestinations,
    setImportDate,
    setPreview,
    setPreviewCompanyId,
    setSupplierId,
    setup,
    setupError,
    setupLoading,
    stockSignature,
    supplierId,
    verifyStockMutation,
  } = usePropertiesIntercompanyPOImportState();

  return (
    <div className="space-y-4 pb-10" data-testid="properties-po-import">
      <PageHeader title="PO Import (Excel)">
        <Button variant="outline" asChild data-testid="button-download-template">
          <a href="/api/po-import/template" download="po-import-template.xlsx">
            <Download className="mr-2 h-4 w-4" />
            Download Template
          </a>
        </Button>
      </PageHeader>

      {setupError && (
        <p role="alert" className="text-destructive">
          {(setupError as Error).message}
        </p>
      )}
      {setupLoading && <p className="text-sm text-muted-foreground">{copy.parsing}</p>}

      <PropertiesIntercompanyPOImportCardSection
        changeDefault={changeDefault}
        changeFile={changeFile}
        companyId={companyId}
        copy={copy}
        defaultDestinationId={defaultDestinationId}
        file={file}
        fileInputVersion={fileInputVersion}
        importDate={importDate}
        importMutation={importMutation}
        navigate={navigate}
        previewMutation={previewMutation}
        setImportDate={setImportDate}
        setSupplierId={setSupplierId}
        setup={setup}
        supplierId={supplierId}
      />

      {preview && previewCompanyId === companyId && (
        <Card data-testid="intercompany-po-preview">
          <CardHeader>
            <CardTitle>Preview &amp; Validation</CardTitle>
            <CardDescription>
              Review the data and destination before importing. {preview.containers.length} container(s) found
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview.containers.map((container) => {
              const selected = destinations[container.containerNumber];
              const defaultName =
                setup?.destinations.find((company) => String(company.id) === defaultDestinationId)?.name ?? "";
              const charges = container.charges;
              const chargeRows: Array<[string, number, boolean?]> = charges
                ? [
                    ["Freight", Number(charges.freight)],
                    ["Surcharge", Number(charges.surcharge)],
                    ["Fumigation", Number(charges.fumigation)],
                    ["Discount", Number(charges.discount), true],
                    ["Document Charges", Number(charges.documentCharges)],
                  ]
                : [["Charges", Number(container.chargesTotal)]];
              return (
                <div
                  key={container.containerNumber}
                  className="mb-6 space-y-4"
                  data-testid={`po-container-${container.containerNumber}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">Container: {container.containerNumber}</h3>
                    <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:w-auto">
                      <span className="text-muted-foreground">{container.itemsCount} items</span>
                      <span className="text-muted-foreground">{container.posCount} PO(s)</span>
                      <select
                        aria-label={`Destination: ${container.containerNumber}`}
                        className="flex h-11 w-full rounded-md sm:h-9 sm:w-auto sm:min-w-[200px] border border-input bg-background px-3 text-sm"
                        value={selected?.overridden ? selected.destinationCompanyId : "__default"}
                        disabled={importMutation.isPending}
                        data-testid={`select-destination-${container.containerNumber}`}
                        onChange={(event) =>
                          setDestinations((current) =>
                            updatePropertiesContainerDestination(
                              current,
                              container.containerNumber,
                              event.target.value === "__default" ? null : event.target.value,
                              defaultDestinationId
                            )
                          )
                        }
                      >
                        <option value="__default">{defaultName || "Select destination"}</option>
                        {(setup?.destinations ?? []).map((company) => (
                          <option key={company.id} value={company.id}>
                            {company.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {container.items && container.items.length > 0 && (
                    <div className="max-h-[480px] overflow-auto rounded-md border max-sm:max-h-none max-sm:overflow-visible">
                      <Table mobileLayout="cards" data-mobile-card-density="compact">
                        <TableHeader className="sticky top-0 z-10 bg-background">
                          <TableRow>
                            <TableHead>PO Number</TableHead>
                            <TableHead>Item Name</TableHead>
                            <TableHead className="text-right">Quantity</TableHead>
                            <TableHead className="text-right">Rate</TableHead>
                            <TableHead className="text-right">Line Total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {container.items.map((item, itemIdx) => (
                            <TableRow key={itemIdx}>
                              <TableCell>{item.poNumber}</TableCell>
                              <TableCell>{item.itemName || item.barcode || "Unmatched item"}</TableCell>
                              <TableCell className="text-right">
                                {Number(item.quantity).toLocaleString("en-US")}
                              </TableCell>
                              <TableCell className="text-right">{currency(item.rate)}</TableCell>
                              <TableCell className="text-right font-medium">{currency(item.lineTotal)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-4 rounded-md bg-muted p-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-muted-foreground">Items Total</p>
                      <p className="text-lg font-semibold">{currency(container.itemsTotal)}</p>
                    </div>
                    {chargeRows
                      .filter(([, amount]) => amount > 0)
                      .map(([label, amount, negative]) => (
                        <div key={label}>
                          <p className="text-sm text-muted-foreground">{label}</p>
                          <p className={`text-lg font-semibold ${negative ? "text-red-500" : ""}`}>
                            {negative ? "-" : ""}
                            {currency(amount)}
                          </p>
                        </div>
                      ))}
                    <div className="col-span-full border-t pt-2">
                      <p className="text-sm text-muted-foreground">Grand Total</p>
                      <p className="text-xl font-bold">{currency(container.grandTotal)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="space-y-3 rounded-md border p-3" data-testid="properties-po-stock-review">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!readyToPost || verifyStockMutation.isPending}
                  onClick={() =>
                    verifyStockMutation.mutate({
                      requestedCompanyId: companyId,
                      signature: stockSignature,
                    })
                  }
                  data-testid="button-verify-destination-stock"
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  {verifyStockMutation.isPending ? copy.verifyingStock : copy.verifyStock}
                </Button>
                {currentStockReview && (
                  <div className="text-sm" data-testid="stock-review-counts">
                    {copy.stockCreatedCount}: <strong>{currentStockReview.createdItemCount}</strong> ·{" "}
                    {copy.stockReusedCount}: <strong>{currentStockReview.reusedLineCount}</strong>
                    {!!currentStockReview.createdPropertiesItemCount && (
                      <>
                        {" "}
                        · {copy.stockPropertiesCreatedCount}:{" "}
                        <strong>{currentStockReview.createdPropertiesItemCount}</strong>
                      </>
                    )}
                  </div>
                )}
              </div>
              {currentStockReview && (
                <>
                  <p className="text-xs text-muted-foreground">{copy.stockReviewDetails}</p>
                  <div className="overflow-x-auto">
                    <Table mobileLayout="cards" data-mobile-card-density="compact">
                      <TableHeader>
                        <TableRow>
                          <TableHead>{copy.container}</TableHead>
                          <TableHead>{copy.destination}</TableHead>
                          <TableHead>{copy.code}</TableHead>
                          <TableHead>{copy.stockAction}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {currentStockReview.rows.slice(0, 30).map((row) => (
                          <TableRow key={`${row.containerNumber}:${row.excelRow}`}>
                            <TableCell>{row.containerNumber}</TableCell>
                            <TableCell>
                              {setup?.destinations.find((company) => company.id === row.destinationCompanyId)?.name ??
                                row.destinationCompanyId}
                            </TableCell>
                            <TableCell>
                              {row.code} — {row.name} ({row.uom})
                            </TableCell>
                            <TableCell>{row.action === "create" ? copy.stockCreate : copy.stockReuse}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {currentStockReview.rows.length > 30 && (
                    <p className="text-xs text-muted-foreground">{copy.stockReviewMore}</p>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={importMutation.isPending}
                onClick={() => {
                  setPreview(null);
                  setDestinations({});
                  setPreviewCompanyId(null);
                }}
              >
                {copy.clear}
              </Button>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">{copy.ready}</p>
                <Button
                  type="button"
                  data-testid="button-import"
                  disabled={!readyToPost}
                  onClick={() => importMutation.mutate(companyId)}
                >
                  <PackageCheck className="mr-2 h-4 w-4" />
                  {importMutation.isPending ? copy.confirming : copy.confirm}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {copy.readyExplanation} {copy.rerunBlocked}
            </p>
          </CardContent>
        </Card>
      )}

      {outcome && (
        <Card data-testid="intercompany-po-import-result">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackageCheck className="h-5 w-5" /> {copy.posted}
            </CardTitle>
            <CardDescription>
              {copy.batch}: {outcome.batchId} · {copy.linked}: {outcome.containerCount} ·{" "}
              {currency(outcome.totalIntercompanyCost)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm" data-testid="imported-stock-item-count">
              {copy.importedStockCount}: <strong>{outcome.createdDestinationStockItems ?? 0}</strong>
            </p>
            <Table mobileLayout="cards" data-mobile-card-density="compact">
              <TableHeader>
                <TableRow>
                  <TableHead>{copy.container}</TableHead>
                  <TableHead>{copy.destination}</TableHead>
                  <TableHead>{copy.destinationPo}</TableHead>
                  <TableHead>{copy.landed}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {outcome.containers.map((row) => (
                  <TableRow key={row.containerNumber}>
                    <TableCell>{row.containerNumber}</TableCell>
                    <TableCell>
                      {setup?.destinations.find((company) => company.id === row.destinationCompanyId)?.name ??
                        row.destinationCompanyId}
                    </TableCell>
                    <TableCell>{row.destinationPoId}</TableCell>
                    <TableCell>{currency(row.landedTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate("/properties/containers")}>{copy.openContainers}</Button>
              <Button variant="outline" onClick={() => navigate("/properties/tracking")}>
                {copy.openTracking}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {canConfigureTrading && <ExistingPoReviewPanel key={companyId} companyId={companyId} />}
    </div>
  );
}
