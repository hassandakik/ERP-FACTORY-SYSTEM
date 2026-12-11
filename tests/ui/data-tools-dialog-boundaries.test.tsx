import { useState } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { DataToolsTab } from "@/pages/settings/DataToolsTab";
import { SilentTransferDialog } from "@/pages/settings/datatoolstab/SilentTransferDialog";
import { buildSilentImportPreview } from "@/pages/settings/datatoolstab/useSilentAdjustmentImport";
import { validateStockImportRows } from "@/pages/settings/datatoolstab/useStockImport";
import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

const company = {
  selectedCompany: { id: 4, name: "GC Lshi", companyType: "erp" } as Company,
  companies: [],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: async () => true,
};
const locations = [
  { id: 11, name: "Main" },
  { id: 12, name: "Warehouse" },
];

function TransferHost() {
  const [openRequest, setOpenRequest] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setOpenRequest((n) => n + 1)}>
        request transfer
      </button>
      <SilentTransferDialog openRequest={openRequest} locations={locations} />
    </>
  );
}

describe("Data tools dialog boundaries", () => {
  it("opens the silent transfer dialog only on request and starts each opening without the previous file", () => {
    installFakeApi();
    renderWithProviders(<TransferHost />);
    expect(screen.queryByText("Silent Stock Transfer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("request transfer"));
    expect(screen.getByRole("heading", { name: "Silent Stock Transfer" })).toBeInTheDocument();
    const file = new File(["x"], "moves.xlsx");
    fireEvent.change(screen.getByTestId("input-silent-transfer-file"), { target: { files: [file] } });
    expect(screen.getByText("Selected: moves.xlsx")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Selected: moves.xlsx")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("request transfer"));
    expect(screen.getByRole("heading", { name: "Silent Stock Transfer" })).toBeInTheDocument();
    expect(screen.queryByText("Selected: moves.xlsx")).not.toBeInTheDocument();
  });

  it("opens each tool dialog from its card on the Data Tools page", async () => {
    const api = installFakeApi();
    api.get("/api/locations", locations);
    renderWithProviders(
      <CompanyContext.Provider value={company}>
        <DataToolsTab />
      </CompanyContext.Provider>
    );
    expect(await screen.findByText("Silent Production / Consumption")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-open-silent-production"));
    expect(screen.getByRole("heading", { name: "Silent Production / Consumption" })).toBeInTheDocument();
    expect(screen.getByTestId("button-type-production")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-silent-prod-cancel"));

    fireEvent.click(screen.getByTestId("button-open-silent-transfer"));
    expect(screen.getByRole("heading", { name: "Silent Stock Transfer" })).toBeInTheDocument();
  });

  it("keeps the stock import rules: barcode required, non-zero quantity, non-negative rate", () => {
    const { rows, errors } = validateStockImportRows([
      { Item_barcode: " A1 ", quantity: "-3", rate: "2", value: "6", stockGroupCode: " G " },
      { Item_barcode: "", quantity: "1", rate: "1", value: "1" },
      { Item_barcode: "B2", quantity: "0", rate: "1", value: "0" },
      { Item_barcode: "C3", quantity: "2", rate: "-1", value: "0" },
    ]);
    expect(rows).toEqual([{ Item_barcode: "A1", stockGroupCode: "G", quantity: "-3", rate: "2", value: "6" }]);
    expect(errors).toEqual([
      "Row 3: Item_barcode is required",
      "Row 4: Quantity must be a non-zero number (negative quantities are allowed)",
      "Row 5: Rate must be >= 0",
    ]);
  });

  it("matches silent adjustment rows by code, then by name, against live location stock", () => {
    const preview = buildSilentImportPreview(
      [
        { Code: "blt", "Qty Change": 5, Rate: 2 },
        { Name: "Nut", "Qty Change": -30 },
        { Code: "ZZZ", Name: "Ghost", "Qty Change": 4 },
      ],
      [
        { id: 7, code: "BLT", name: "Bolt" },
        { id: 8, code: "NUT", name: "Nut" },
      ],
      [
        { stockItemId: 7, stockItemName: "Bolt", stockItemCode: "BLT", quantity: "8" },
        { stockItemId: 8, stockItemName: "Nut", stockItemCode: "NUT", quantity: "20" },
      ]
    );
    expect(
      preview.map(({ stockItemId, currentQty, newQty, status }) => ({ stockItemId, currentQty, newQty, status }))
    ).toEqual([
      { stockItemId: 7, currentQty: 8, newQty: 13, status: "ok" },
      { stockItemId: 8, currentQty: 20, newQty: 0, status: "to_zero" },
      { stockItemId: null, currentQty: 0, newQty: 4, status: "not_found" },
    ]);
  });
});
