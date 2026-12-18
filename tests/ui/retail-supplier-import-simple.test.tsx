import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailSupplierImportDialog } from "@/pages/retail/RetailSupplierImportDialogView";
import { useRetailSupplierImportDialogState } from "@/pages/retail/useRetailSupplierImportDialogState";

vi.mock("@/pages/retail/useRetailSupplierImportDialogState", () => ({
  useRetailSupplierImportDialogState: vi.fn(),
}));
vi.mock("@/pages/retail/RetailSupplierImportHistory", () => ({
  RetailSupplierImportHistory: () => null,
}));
vi.mock("@/pages/retail/retailLabels", () => ({
  RetailLabelPrintDialog: () => null,
}));

type ImportState = ReturnType<typeof useRetailSupplierImportDialogState>;
/** The dialog's state with spies, and only the save mutation fields the dialog reads. */
type ImportStateDouble = Partial<Omit<ImportState, "saveMutation">> & {
  saveMutation: Pick<ImportState["saveMutation"], "isPending" | "mutate">;
};

function makeState(): ImportState {
  const double: ImportStateDouble = {
    open: true,
    historyOpen: false,
    receiptLabelsOpen: false,
    onOpenChange: vi.fn(),
    supplierId: "",
    locationId: "",
    sackReference: "",
    setSackReference: vi.fn(),
    invoiceDate: "2026-11-28",
    currency: "USD",
    suppliers: [],
    locations: [],
    rows: [],
    suppliersFailed: false,
    locationsFailed: false,
    exchangeRate: "",
    needsRate: false,
    validRate: true,
    busy: false,
    fileError: "",
    invoiceFileError: "",
    postingError: "",
    purchaseResult: null,
    readyForPosting: false,
    receiptLabelItems: [],
    importKey: "retail-supplier-test",
    companyId: 1,
    setSupplierId: vi.fn(),
    setLocationId: vi.fn(),
    setInvoiceDate: vi.fn(),
    setCurrency: vi.fn(),
    setExchangeRate: vi.fn(),
    setPostingError: vi.fn(),
    setPurchaseResult: vi.fn(),
    setImportKey: vi.fn(),
    setHistoryOpen: vi.fn(),
    setInvoiceFile: vi.fn(),
    setInvoiceFileError: vi.fn(),
    uploadedInvoiceCache: { current: null },
    setReceiptLabelsOpen: vi.fn(),
    setReceiptLabelItems: vi.fn(),
    handleSpreadsheet: vi.fn(),
    toast: vi.fn(),
    saveMutation: { isPending: false, mutate: vi.fn() },
  };
  return double as ImportState;
}

describe("simplified retail supplier import", () => {
  it("retains the required receipt controls, optional invoice attachment, template and spreadsheet only", () => {
    const state = makeState();
    vi.mocked(useRetailSupplierImportDialogState).mockReturnValue(state);
    render(<RetailSupplierImportDialog open onOpenChange={vi.fn()} />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Supplier *")).toBeTruthy();
    expect(screen.getByLabelText("Receiving location *")).toBeTruthy();
    expect(screen.getByLabelText("Receipt date *")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Sack reference (optional)"), { target: { value: "SACK-001" } });
    expect(state.setSackReference).toHaveBeenCalledWith("SACK-001");
    expect(screen.getByLabelText("Invoice currency")).toBeTruthy();
    expect(screen.getByLabelText("Supplier invoice attachment (optional)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download template" })).toBeTruthy();
    const upload = screen.getByLabelText("Upload Excel / CSV *");
    expect(screen.queryByLabelText(/Supplier invoice \/ reference/)).toBeNull();
    expect(screen.queryByLabelText(/Partial delivery/)).toBeNull();
    expect(screen.queryByLabelText(/Product image ZIP/)).toBeNull();
    expect(screen.queryByText(/Confirming receives additional units/)).toBeNull();
    expect(screen.queryByText(/One line per product color\/size/)).toBeNull();
    const spreadsheet = new File(["data"], "items.csv", { type: "text/csv" });
    fireEvent.change(upload, { target: { files: [spreadsheet] } });
    expect(state.handleSpreadsheet).toHaveBeenCalledWith(spreadsheet);
    expect((screen.getByRole("button", { name: "Confirm supplier purchase" }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });

  it("still shows validation errors and enables the existing confirmation action only when ready", () => {
    const state = makeState();
    vi.mocked(useRetailSupplierImportDialogState).mockReturnValue({
      ...state,
      currency: "EUR",
      needsRate: true,
      validRate: false,
      fileError: "Missing Quantity column",
    });
    const { rerender } = render(<RetailSupplierImportDialog open onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Historical exchange rate *")).toBeTruthy();
    expect(screen.getByText("A positive exchange rate is required.")).toBeTruthy();
    expect(screen.getByText("Missing Quantity column")).toBeTruthy();
    vi.mocked(useRetailSupplierImportDialogState).mockReturnValue({ ...state, readyForPosting: true });
    rerender(<RetailSupplierImportDialog open onOpenChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm supplier purchase" }));
    expect(state.saveMutation.mutate).toHaveBeenCalledTimes(1);
  });
});
