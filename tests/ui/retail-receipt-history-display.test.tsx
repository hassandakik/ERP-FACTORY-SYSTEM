import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { RetailReceiptFilterFields, EMPTY_RECEIPT_FILTERS, appendReceiptFilters } from "@/pages/retail/RetailReceiptFilterFields";
import { RetailSupplierImportHistory } from "@/pages/retail/RetailSupplierImportHistory";
import { renderWithProviders } from "./helpers";

describe("Retail receipt display", () => {
  it.each([
    ["DD/MM/YYYY", "27/11/2026", "dd/mm/yyyy"],
    ["MM/DD/YYYY", "11/27/2026", "mm/dd/yyyy"],
  ] as const)("uses %s for the receipt table and calendar fields", async (dateFormat, expectedDate, placeholder) => {
    const rows = [
      { operationId: 1, invoiceDate: "2026-11-27", supplierName: "HMD", invoiceReference: "AUTO-hidden-reference",
        sackCode: "SACK-001", locationName: "Main", unitsReceived: 19, currency: "USD", purchaseTotal: "19.000000", voucherId: 18557 },
      { operationId: 2, invoiceDate: "2026-11-27", supplierName: "Second supplier", invoiceReference: "hidden-second-invoice",
        locationName: "Main", unitsReceived: 10, currency: "USD", purchaseTotal: "10.500000", voucherId: 18554 },
    ];
    renderWithProviders(
      <DateFormatProvider>
        <RetailSupplierImportHistory open onOpenChange={vi.fn()} companyId={1} onReprint={vi.fn()} />
      </DateFormatProvider>,
      { seedQueries: [
        [["/api/user-preferences"], { dateFormat }],
        [["retail-supplier-import-history", 1, "", 0, EMPTY_RECEIPT_FILTERS], { rows, nextOffset: null }],
      ] }
    );
    expect(await screen.findAllByText(expectedDate)).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Supplier" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Voucher" })).not.toBeInTheDocument();
    expect(screen.getByText("HMD")).toBeInTheDocument();
    expect(screen.queryByText("AUTO-hidden-reference")).not.toBeInTheDocument();
    expect(screen.queryByText("#18557")).not.toBeInTheDocument();
    expect(screen.getByText("$19")).toBeInTheDocument();
    expect(screen.getByText("$10.5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Received from" })).toHaveTextContent(placeholder);
    expect(screen.getByRole("button", { name: "Received to" })).toHaveTextContent(placeholder);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Received from" }));
    const picker = await screen.findByRole("dialog", { name: "Received from" });
    await user.click(within(picker).getByRole("button", { name: "Clear date" }));
    expect(screen.queryByRole("dialog", { name: "Received from" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Sacks & supplier stock receipts" })).toBeInTheDocument();
  });

  it("selects a date through the shared calendar and keeps ISO values for the API", async () => {
    const onChange = vi.fn();
    const value = { receivedFrom: "2026-11-27", receivedTo: "2026-11-30", sack: "SACK-001" };
    renderWithProviders(
      <DateFormatProvider><RetailReceiptFilterFields value={value} onChange={onChange} /></DateFormatProvider>,
      { seedQueries: [[["/api/user-preferences"], { dateFormat: "DD/MM/YYYY" }]] }
    );
    const from = screen.getByRole("button", { name: "Received from" });
    expect(from).toHaveTextContent("27/11/2026");
    const user = userEvent.setup();
    await user.click(screen.getByTestId("button-prev-day"));
    expect(from).not.toHaveTextContent("27/11/2026");
    await user.click(screen.getByTestId("button-next-day"));
    expect(from).toHaveTextContent("27/11/2026");
    await user.click(from);
    const picker = await screen.findByRole("dialog", { name: "Received from" });
    await user.click(within(picker).getByRole("button", { name: /November 20(th)?, 2026/ }));
    expect(from).toHaveTextContent("20/11/2026");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const expected = { ...value, receivedFrom: "2026-11-20" };
    expect(onChange).toHaveBeenCalledWith(expected);
    expect(appendReceiptFilters(new URLSearchParams(), expected).get("receivedFrom")).toBe("2026-11-20");
    await user.click(screen.getByRole("button", { name: "Received to" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Received to" })).getByRole("button", { name: "Clear date" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...expected, receivedTo: "" });
  });
});
