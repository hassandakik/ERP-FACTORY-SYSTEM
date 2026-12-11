/**
 * REF stock transfer: validating pasted/scanned codes, confirming a transfer
 * or a LOST batch through the shared confirm dialog, keeping only valid codes,
 * importing a CSV, and reversing a transfer from the history.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { ConfirmHost } from "@/components/ConfirmHost";
import FactoryRefStockTransfer from "@/pages/factory/ref-stock-transfer/FactoryRefStockTransfer";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const BASE = "/api/factory/ref-stock-transfers";
const options = {
  locations: [
    { id: 1, name: "Main" },
    { id: 2, name: "Yard" },
  ],
  businessDate: "2026-12-06",
};
const ready = (reference: string) => ({ reference, articleCode: "A1", productName: "Shirts", weightKg: "45" });
const receipt = {
  voucherNumber: "RST-1",
  sourceLocationId: 1,
  destinationLocationId: 2,
  sourceLocationName: "Main",
  destinationLocationName: "Yard",
  businessDate: "2026-12-06",
  createdAt: "2026-12-06T08:00:00.000Z",
  createdBy: "loader",
  notes: "",
  items: [ready("REF1")],
};

function open(rest: RenderPageOptions = {}) {
  const { api, ...more } = rest;
  return renderPage(
    <>
      <ConfirmHost />
      <FactoryRefStockTransfer companyId={1} options={options} />
    </>,
    {
      appMode: "factory",
      axe: FACTORY_AXE,
      ...more,
      api: (fake) => {
        fake.get(BASE, []);
        fake.get(BASE + "/lost", { rows: [], nextAfterId: null });
        api?.(fake);
      },
    }
  );
}

beforeEach(() => {
  vi.spyOn(crypto, "randomUUID").mockReturnValue("11111111-1111-4111-8111-111111111111");
});

describe("REF stock transfer", () => {
  it("validates pasted and scanned codes, then confirms the transfer", async () => {
    const page = open({
      api: (api) => {
        api.post(BASE + "/preview", [ready("REF1"), ready("REF2")]);
        api.post(BASE + "/confirm", { ...receipt, items: [ready("REF1"), ready("REF2")] });
      },
    });
    const validate = screen.getByRole("button", { name: "Validate REF codes" });
    expect(validate).toBeDisabled();
    await page.user.selectOptions(screen.getByLabelText("From location"), "1");
    await page.user.selectOptions(screen.getByLabelText("To location"), "2");
    expect(within(screen.getByLabelText("To location")).queryByRole("option", { name: "Main" })).toBeNull();
    await page.user.type(screen.getByLabelText(/Paste REF codes/), "REF1");
    await page.user.type(screen.getByLabelText(/Scan individual REF barcode/), "REF2{Enter}");
    expect(screen.getByText("2 REF codes entered")).toBeInTheDocument();
    await page.user.click(validate);

    expect(await screen.findByText("2 ready · 0 rejected")).toBeInTheDocument();
    expect(page.sent("POST", BASE + "/preview")).toEqual([
      { expectedCompanyId: 1, references: ["REF1", "REF2"], notes: "", sourceLocationId: 1, destinationLocationId: 2 },
    ]);
    await page.user.click(screen.getByRole("button", { name: "Confirm transfer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Move 2 bales to the destination?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(/Completed: 2 bales moved from Main to Yard/)).toBeInTheDocument();
    expect(page.sent("POST", BASE + "/confirm")).toEqual([
      {
        expectedCompanyId: 1,
        references: ["REF1", "REF2"],
        notes: "",
        sourceLocationId: 1,
        destinationLocationId: 2,
        requestId: "11111111-1111-4111-8111-111111111111",
      },
    ]);
  });

  it("sends nothing when the confirmation is cancelled, and keeps only valid codes on request", async () => {
    const page = open({
      api: (api) => api.post(BASE + "/preview", [ready("REF1"), { reference: "BAD", error: "Unknown REF" }]),
    });
    await page.user.selectOptions(screen.getByLabelText("From location"), "1");
    await page.user.selectOptions(screen.getByLabelText("To location"), "2");
    await page.user.type(screen.getByLabelText(/Paste REF codes/), "REF1\nBAD");
    await page.user.click(screen.getByRole("button", { name: "Validate REF codes" }));
    expect(await screen.findByText("1 ready · 1 rejected")).toBeInTheDocument();
    expect(screen.getByText("Unknown REF")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm transfer" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Keep valid codes only" }));
    expect(screen.getByLabelText(/Paste REF codes/)).toHaveValue("REF1");
    expect(screen.queryByText("1 ready · 1 rejected")).not.toBeInTheDocument();
    expect(page.sent("POST", BASE + "/confirm")).toEqual([]);
  });

  it("marks bales LOST from any location after confirmation", async () => {
    const page = open({
      api: (api) => {
        api.post(BASE + "/lost/preview", [{ ...ready("REF9"), locationName: "Yard", status: "available" }]);
        api.post(BASE + "/lost/confirm", { voucherNumber: "LOST-1", items: [ready("REF9")] });
      },
    });
    await page.user.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(screen.queryByLabelText("To location")).toBeNull();
    await page.user.type(screen.getByLabelText(/Paste REF codes/), "REF9");
    await page.user.type(screen.getByLabelText("Notes"), "missing at count");
    await page.user.click(screen.getByRole("button", { name: "Validate REF codes" }));
    expect(await screen.findByText("Last known location")).toBeInTheDocument();
    expect(page.sent("POST", BASE + "/lost/preview")).toEqual([
      { expectedCompanyId: 1, references: ["REF9"], notes: "missing at count" },
    ]);
    await page.user.click(screen.getByRole("button", { name: "Confirm mark as lost" }));
    const dialog = await screen.findByRole("alertdialog", { name: /Mark 1 bales LOST/ });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(/1 bales marked LOST/)).toBeInTheDocument();
  });

  it("imports codes from a CSV and refuses an oversized list", async () => {
    const page = open();
    const input = screen.getByLabelText("Import Excel REF codes");
    await page.user.upload(input, new File(["REF1\nREF2\n"], "codes.csv", { type: "text/csv" }));
    await waitFor(() => expect(screen.getByLabelText(/Paste REF codes/)).toHaveValue("REF1\nREF2"));
    const many = Array.from({ length: 5001 }, (_, i) => "REF" + i).join("\n");
    await page.user.upload(input, new File([many], "many.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Maximum 5,000 REF codes per transfer.");
  });

  it("reverses a completed transfer from the history after confirmation", async () => {
    const page = open({
      api: (api) => {
        api.get(BASE, [receipt, { ...receipt, voucherNumber: "RST-0", reversed: true }]);
        api.post(BASE + "/reverse", {
          ...receipt,
          voucherNumber: "RST-2",
          sourceLocationName: "Yard",
          destinationLocationName: "Main",
        });
      },
    });
    expect(await screen.findByText(/1 bales · Completed · RST-1/)).toBeInTheDocument();
    expect(screen.getByText(/Reversed · RST-0/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reverse" })).toHaveLength(1);
    await page.user.click(screen.getAllByRole("button", { name: "Details" })[0]);
    expect(screen.getByText("REF1 · A1 · Shirts · 45 kg")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Reverse" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Reverse this transfer?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(/Completed: 1 bales moved from Yard to Main/)).toBeInTheDocument();
    expect(page.sent("POST", BASE + "/reverse")).toEqual([{ expectedCompanyId: 1, voucherNumber: "RST-1" }]);
  });
});
