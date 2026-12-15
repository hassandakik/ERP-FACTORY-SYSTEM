import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  ExternalSackReceiptFields,
  useExternalSackDraft,
} from "../../client/src/pages/retail/ExternalSackReceiptFields";

afterEach(cleanup);

it("saves an external invoice in its original currency using the entered currency units per USD", () => {
  const save = vi.fn();
  function Draft() {
    const form = useExternalSackDraft();
    return (
      <>
        <ExternalSackReceiptFields
          form={form}
          disabled={false}
          suppliers={[{ id: 1, name: "Supplier One" }]}
          locations={[{ id: 2, code: "MAIN", name: "Shop" }]}
        />
        <button disabled={!form.ready} onClick={() => save(form.payload("receipt-currency-test"))}>
          Save
        </button>
      </>
    );
  }
  render(<Draft />);
  function enter(label: string, value: string) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  enter("Supplier", "1");
  enter("Receiving location", "2");
  enter("Sack barcode / reference", "S-001");
  enter("Supplier invoice reference", "INV-1");
  enter("Sack item name", "Mixed cotton");
  enter("Invoice currency", "ZMW");
  enter("Total sack cost (ZMW)", "4650.50");
  const button = screen.getByRole("button", { name: "Save" });
  expect(button).toBeDisabled();
  enter("Exchange rate (ZMW per 1 USD)", "0");
  expect(button).toBeDisabled();
  enter("Exchange rate (ZMW per 1 USD)", "23.2525");
  fireEvent.click(button);
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ currency: "ZMW", totalCost: "4650.50", exchangeRate: "23.2525" })
  );
  enter("Invoice currency", "EUR");
  expect(button).toBeDisabled();
  enter("Invoice currency", "USD");
  expect(screen.queryByLabelText(/Exchange rate/)).toBeNull();
  fireEvent.click(button);
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ currency: "USD", exchangeRate: "1" }));
});
