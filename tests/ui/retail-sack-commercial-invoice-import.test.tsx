/**
 * The external-supplier commercial invoice preview lists one editable row per
 * physical sack. Editing a barcode or name updates only that sack, and a
 * duplicate barcode blocks the import until it is made unique.
 */
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { SackCommercialInvoiceImport } from "@/pages/retail/SackCommercialInvoiceImport";
import type { SackInvoiceBatch } from "@/pages/retail/retailSackCommercialInvoice";
import type { SackManagementModel } from "@/pages/retail/useSackManagement";

const batch: SackInvoiceBatch = {
  invoice: { reference: "CI-77", date: "2026-12-01", lines: [], quantity: 2, subtotal: 100, charges: 20, total: 120 },
  sacks: [
    { sackReference: "SK-1", name: "Shirts", articleCode: "ART-1", goodsCostCents: 6000, allocatedCents: 7200 },
    { sackReference: "SK-2", name: "Trousers", articleCode: "ART-2", goodsCostCents: 4000, allocatedCents: 4800 },
  ],
};

function Harness() {
  const [invoiceBatch, setInvoiceBatch] = useState<SackInvoiceBatch | null>(batch);
  const model = {
    disabled: false,
    source: "external",
    invoiceBatch,
    setInvoiceBatch,
    setContentsBusy: () => undefined,
  } as unknown as SackManagementModel;
  return <SackCommercialInvoiceImport model={model} />;
}

it("edits one sack's barcode and name and flags duplicate barcodes", () => {
  render(<Harness />);
  const table = screen.getByRole("table");
  expect(within(table).getByText("ART-2")).toBeInTheDocument();
  expect(within(table).getByText("USD 72.00")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Name for sack 2"), { target: { value: "Jeans" } });
  expect(screen.getByLabelText("Name for sack 2")).toHaveValue("Jeans");
  expect(screen.getByLabelText("Name for sack 1")).toHaveValue("Shirts");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Barcode for sack 2"), { target: { value: "sk-1" } });
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid name and a unique barcode for each sack.");
});
