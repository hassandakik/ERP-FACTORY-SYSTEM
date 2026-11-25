import { utils } from "@/lib/excelHelper";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import type { useSpContainerDetailViewState } from "./useSpContainerDetailViewState";

type PricedContainer = NonNullable<ReturnType<typeof useSpContainerDetailViewState>["spc"]>;

export function buildSpPricedContainerWorkbook({
  spc,
  discountFactor,
  baseCostAfterDiscount,
  chargesTotal,
  invoiceCharges,
}: {
  spc: PricedContainer;
  discountFactor: number;
  baseCostAfterDiscount: number;
  chargesTotal: number;
  invoiceCharges: ReturnType<typeof spContainerInvoiceChargeLines>;
}) {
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
  return workbook;
}
