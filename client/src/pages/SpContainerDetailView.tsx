import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
// Extracted from ./ContainerDetailPage.tsx to keep that module under the source-size cap.
import { queryClient } from "@/lib/queryClient";
import { SpOffloadDialog } from "@/components/SpOffloadDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exportFileName } from "@/lib/exportFile";
import { ExcelJS, utils, writeFile } from "@/lib/excelHelper";
import { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import ContainerDetailERP from "./ContainerDetail";
import { fmt2, useSpContainerDetailViewState } from "./useSpContainerDetailViewState";
import { SpContainerDetailViewDialogSection } from "./SpContainerDetailViewDialogSection";
import { SpContainerDetailHeader } from "./SpContainerDetailHeader";
import { SpContainerDetailSummaryCards } from "./SpContainerDetailSummaryCards";
import { SpContainerDetailItemsTable } from "./SpContainerDetailItemsTable";
import { SpContainerDetailCostSummary } from "./SpContainerDetailCostSummary";
import { SpContainerPrepaidChargesCard } from "./SpContainerPrepaidChargesCard";
import { SpContainerOffloadChargesTable } from "./SpContainerOffloadChargesTable";

export function SpContainerDetailView() {
  const {
    editForm,
    editMutation,
    formatDisplayDate,
    id,
    isLoading,
    openEdit,
    recordChanges,
    setShowEditDialog,
    setShowOffloadDialog,
    showEditDialog,
    showOffloadDialog,
    spc,
    suppliers,
    toast,
  } = useSpContainerDetailViewState();

  if (isLoading) {
    return (
      <div className="p-6 space-y-4" data-testid="sp-container-detail">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-40" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  // The skeleton return above guarantees loading has finished here, so a
  // missing body or `{ message }` error body means the container is not an SP
  // container — fall back to the ERP detail page.
  if (!spc || "message" in spc) {
    return <ContainerDetailERP />;
  }

  const discountFactor = 1 - parseFloat(spc.discountPct ?? "0") / 100;
  const baseCostAfterDiscount = (spc.lines ?? []).reduce((sum: number, l) => {
    return sum + parseFloat(l.qty ?? "0") * parseFloat(l.unitRateUsd ?? "0") * discountFactor;
  }, 0);

  const title = spc.containerNumber || spc.invoiceNumber || "Container #" + spc.id;
  const invoiceCharges = spContainerInvoiceChargeLines(spc);
  const chargesTotal = invoiceCharges.reduce((total, charge) => total + charge.amountUsd, 0);
  const totalQty = (spc.lines ?? []).reduce((sum, line) => sum + parseFloat(line.qty ?? "0"), 0);
  const grossItemsTotal = (spc.lines ?? []).reduce(
    (sum, line) => sum + parseFloat(line.qty ?? "0") * parseFloat(line.unitRateUsd ?? "0"),
    0
  );
  const discountTotal = grossItemsTotal - baseCostAfterDiscount;

  const exportInvoice = async (includeCosts: boolean) => {
    try {
      const fileSubject = "container " + String(title);
      if (includeCosts) {
        // Same columns and worksheet name used by ERP's Full Export.
        const items = (spc.lines ?? []).map((line) => ({
          Code: line.articleCode || "",
          Name: line.description || line.articleCode,
          Qty: Number(line.qty || "0"),
          Rate: parseFloat(line.unitRateUsd ?? "0") * discountFactor,
          Value: parseFloat(line.qty ?? "0") * parseFloat(line.unitRateUsd ?? "0") * discountFactor,
        }));
        const workbook = utils.book_new();
        const itemSheet = utils.book_append_sheet(workbook, utils.json_to_sheet(items), "Container Items");
        itemSheet.getColumn(3).numFmt = excelNumberFormat("decimal");
        itemSheet.getColumn(4).numFmt = excelNumberFormat("unit-price", { currencyCode: "USD" });
        itemSheet.getColumn(5).numFmt = excelNumberFormat("money", { currencyCode: "USD" });
        if (invoiceCharges.length > 0) {
          const chargesSheet = utils.book_append_sheet(
            workbook,
            utils.json_to_sheet(
              invoiceCharges.map((charge) => ({
                Type: charge.kind,
                Description: charge.description,
                "Amount (USD)": charge.amountUsd,
              }))
            ),
            "Extra Charges"
          );
          chargesSheet.getColumn(3).numFmt = excelNumberFormat("money", { currencyCode: "USD" });
        }
        const summarySheet = utils.book_append_sheet(
          workbook,
          utils.json_to_sheet([
            {
              "Invoice / PO": spc.invoiceNumber || "",
              "Container Number": spc.containerNumber || "",
              Supplier: spc.supplierName || "",
              "Invoice Date": spc.invoiceDate || "",
              "Items Total": baseCostAfterDiscount,
              "Charges Total": chargesTotal,
              "Recorded Invoice Total": Number(spc.invoiceTotalUsd || 0),
            },
          ]),
          "Summary"
        );
        for (const column of [5, 6, 7]) {
          summarySheet.getColumn(column).numFmt = excelNumberFormat("money", { currencyCode: "USD" });
        }
        await writeFile(workbook, exportFileName(fileSubject, "xlsx"));
      } else {
        // Same printable NO / hidden BARCODE / DESCRIPTION / Q'TY layout as ERP.
        const book = new ExcelJS.Workbook();
        const sheet = book.addWorksheet("Container Items");
        sheet.columns = [
          { key: "no", width: 6 },
          { key: "bc", width: 20, hidden: true },
          { key: "desc", width: 70 },
          { key: "qty", width: 18 },
        ];
        sheet.addRow([spc.supplierName || "", "", "", ""]);
        sheet.mergeCells("A1:D1");
        sheet.addRow(["CONTAINER: " + (spc.containerNumber || ""), "", "", ""]);
        sheet.mergeCells("A2:D2");
        sheet.addRow(["NO", "BARCODE", "DESCRIPTION", "Q'TY"]);
        (spc.lines ?? []).forEach((line, index) => {
          sheet.addRow([
            index + 1,
            line.articleCode || "",
            line.description || line.articleCode,
            Number(line.qty || 0),
          ]);
        });
        sheet.getRow(1).font = { bold: true, size: 13 };
        sheet.getRow(3).font = { bold: true };
        sheet.getColumn(4).numFmt = excelNumberFormat("decimal");
        await writeFile(book, exportFileName(fileSubject + " no cost", "xlsx"));
      }
      toast({ title: "Export successful", description: "Container data downloaded as Excel" });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex flex-col h-full" data-testid="sp-container-detail">
      {/* ERP-standard detail header; native SP records still use SP accounting and lifecycle APIs. */}
      <SpContainerDetailHeader
        title={title}
        spc={spc}
        formatDisplayDate={formatDisplayDate}
        recordChanges={recordChanges}
        openEdit={openEdit}
        setShowOffloadDialog={setShowOffloadDialog}
        exportInvoice={exportInvoice}
      />

      {/* Body */}
      <div className="flex-1 overflow-auto p-4 md:p-6 space-y-5">
        {/* Same summary structure and labels as the ERP container detail. */}
        <SpContainerDetailSummaryCards
          spc={spc}
          baseCostAfterDiscount={baseCostAfterDiscount}
          chargesTotal={chargesTotal}
        />
        {/* Purchase order layout matches the ERP container view. Article codes remain in storage, not the table. */}
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Purchase Orders</h3>
        <SpContainerDetailItemsTable
          spc={spc}
          baseCostAfterDiscount={baseCostAfterDiscount}
          discountFactor={discountFactor}
        />
        {invoiceCharges.length > 0 && (
          <div className="rounded-lg border bg-card overflow-hidden">
            <div className="bg-muted/40 px-4 py-3 text-sm font-semibold">Extra Charges</div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Misc Type</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoiceCharges.map((charge) => (
                  <TableRow key={charge.kind}>
                    <TableCell>{charge.description}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt2(charge.amountUsd)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/20 font-semibold">
                  <TableCell>Total Charges</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt2(chargesTotal)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
        <SpContainerDetailCostSummary
          baseCostAfterDiscount={baseCostAfterDiscount}
          discountTotal={discountTotal}
          spc={spc}
          chargesTotal={chargesTotal}
          totalQty={totalQty}
        />

        {/* Prepaid Charges */}
        {(spc.prepaid ?? []).length > 0 && <SpContainerPrepaidChargesCard spc={spc} />}

        {/* Offload Summary */}
        {spc.status === "offloaded" && spc.offload && (
          <Card>
            <CardHeader className="px-4 pt-4 pb-2">
              <CardTitle className="text-sm">
                Offload Summary
                <span className="ml-2 font-normal text-muted-foreground text-xs">{spc.offload.offloadDate}</span>
              </CardTitle>
            </CardHeader>
            <SpContainerOffloadChargesTable spc={spc} />
          </Card>
        )}

        {/* Notes */}
        {spc.notes && (
          <Card>
            <CardHeader className="px-4 pt-4 pb-2">
              <CardTitle className="text-sm">Notes</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{spc.notes}</p>
            </CardContent>
          </Card>
        )}
      </div>

      <SpOffloadDialog
        open={showOffloadDialog}
        onOpenChange={setShowOffloadDialog}
        container={spc}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: [`/api/sp/containers/${id}`] });
          queryClient.invalidateQueries({ queryKey: ["/api/sp/containers"] });
          setShowOffloadDialog(false);
        }}
      />

      {/* Edit Dialog */}
      <SpContainerDetailViewDialogSection
        editForm={editForm}
        editMutation={editMutation}
        setShowEditDialog={setShowEditDialog}
        showEditDialog={showEditDialog}
        suppliers={suppliers}
      />
    </div>
  );
}
