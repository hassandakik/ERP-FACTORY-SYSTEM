/**
 * Golden Coast Fresh Start PO editor
 * (client/src/pages/container-detail-page/FreshStartPoEditor.tsx), built on the
 * shared FormDialog: Save stays off until a line changes, and saving sends the
 * revised lines with the snapshot of the order the editor opened.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpContainerDetail } from "@/pages/containers/types";
import { FreshStartPoEditor } from "@/pages/container-detail-page/FreshStartPoEditor";
import { poSnapshot, poTotals } from "@shared/freshStartPo";
import { renderWithProviders } from "./helpers";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const invoice = {
  id: 31,
  companyId: 4,
  invoiceNumber: "FS-31",
  goodsOtwVoucherId: 900,
  invoiceTotalUsd: "100.00",
  discountPct: "0",
  freightEstimateUsd: "0",
  surchargeUsd: "0",
  fumigationUsd: "0",
  documentChargesUsd: "0",
  lines: [{ id: 7, stockItemId: 11, qty: "10", unitRateUsd: "10", description: "Cotton", articleCode: "C-1" }],
} as SpContainerDetail;
const original = [{ id: 7, stockItemId: 11, qty: "10", unitRateUsd: "10" }];

let api: FakeApi;

beforeEach(() => {
  api = installFakeApi();
  api.get("/api/stock-items/light", [{ id: 11, name: "Cotton", code: "C-1", active: true }]);
});

afterEach(() => api.restore());

async function openEditor() {
  const user = userEvent.setup();
  renderWithProviders(<FreshStartPoEditor invoice={invoice} />);
  await user.click(screen.getByRole("button", { name: "Edit PO" }));
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByText(/1\. C-1 · Cotton/)).toBeInTheDocument());
  return { user, dialog };
}

it("keeps Save off until a line changes, then posts the revision with the opened snapshot", async () => {
  let posted: unknown;
  api.post("/api/sp/golden-coast/phase8/containers/import-excel", ({ body }) => {
    posted = body;
    return { containerId: 31, invoiceTotalUsd: "120.00" };
  });
  const { user, dialog } = await openEditor();
  const save = within(dialog).getByRole("button", { name: "Save PO" });
  expect(save).toBeDisabled();

  const quantity = within(dialog).getByLabelText("Quantity");
  await user.clear(quantity);
  await user.type(quantity, "12");
  const revised = [{ id: 7, stockItemId: 11, qty: "12", unitRateUsd: "10" }];
  const total = poTotals(invoice, revised)?.total;
  expect(within(dialog).getByText(new RegExp(`Grand total .* → .*${Number(total).toFixed(2)}`))).toBeInTheDocument();
  await waitFor(() => expect(save).toBeEnabled());

  await user.click(save);
  await waitFor(() =>
    expect(posted).toEqual({
      action: "revise-po",
      containerId: 31,
      expected: poSnapshot(invoice, original),
      lines: revised,
    })
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows the server refusal in the dialog and keeps the edit", async () => {
  api.post("/api/sp/golden-coast/phase8/containers/import-excel", respond(409, { message: "PO changed. Refresh." }));
  const { user, dialog } = await openEditor();
  await user.click(within(dialog).getByRole("button", { name: "+ Add product" }));
  await user.click(within(dialog).getByRole("button", { name: "Remove line 2" }));
  const price = within(dialog).getByLabelText("Unit price (USD)");
  await user.clear(price);
  await user.type(price, "11");
  await user.click(within(dialog).getByRole("button", { name: "Save PO" }));
  expect(await within(dialog).findByText(/PO changed\. Refresh\./)).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Unit price (USD)")).toHaveValue("11");
});
