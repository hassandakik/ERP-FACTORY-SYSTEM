/**
 * Raw Production row actions: stock adjustment (add / remove), deducting
 * damaged stock and topping up a mix batch from a source — exact request
 * bodies, what blocks a submit, and the admin authorisation non-admins see.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { openRawStock } from "./rawStockFixtures";

const today = () => new Date().toLocaleDateString("en-CA");

async function openRowDialog(button: string, options: Parameters<typeof openRawStock>[0] = {}) {
  const page = openRawStock(options);
  await page.user.click(await screen.findByTestId(button));
  return { page, dialog: await screen.findByRole("dialog") };
}

describe("Raw stock adjustment", () => {
  it("adds stock to a source with the entered quantity, cost and reference", async () => {
    const { page, dialog } = await openRowDialog("button-adjust-3", {
      api: (api) => api.post("/api/factory/raw-stock/adjustment", { id: 1 }),
    });
    expect(dialog).toHaveAccessibleName("Adjust Stock: Local Sweep");
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "125.5");
    await page.user.type(within(dialog).getByPlaceholderText("0.0000"), "0.21");
    await page.user.type(within(dialog).getByPlaceholderText("e.g. Inv #123"), "INV-77");
    await page.user.type(within(dialog).getByPlaceholderText("Adjustment reason..."), "Recount");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Adjustment" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/raw-stock/adjustment")).toEqual([
        {
          type: "ADD",
          kg: "125.5",
          costPerKg: "0.21",
          currencyCode: "USD",
          supplierId: 3,
          materialLabel: "Local Sweep",
          notes: "Recount",
          reference: "INV-77",
          date: today(),
        },
      ])
    );
    expect(await screen.findByText("Stock adjustment recorded.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cannot be saved twice while the first adjustment is still being recorded", async () => {
    let finish: (reply: unknown) => void = () => undefined;
    const reply = new Promise<unknown>((resolve) => (finish = resolve));
    const { page, dialog } = await openRowDialog("button-adjust-3", {
      api: (api) => api.post("/api/factory/raw-stock/adjustment", () => reply),
    });
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "5");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Adjustment" }));
    const saving = await within(dialog).findByRole("button", { name: "Saving..." });
    expect(saving).toBeDisabled();
    await page.user.click(saving);
    finish({ id: 3 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("POST", "/api/factory/raw-stock/adjustment")).toHaveLength(1);
  });

  it("removes stock on a back-dated adjustment, sending a zero cost when none is entered", async () => {
    const { page, dialog } = await openRowDialog("button-adjust-mobile-3", {
      api: (api) => api.post("/api/factory/raw-stock/adjustment", { id: 2 }),
    });
    await choose(page, within(dialog).getByRole("combobox", { name: "Adjustment Type" }), "Remove Stock (-)");
    const date = within(dialog).getByLabelText("Date", { selector: "input" });
    await page.user.clear(date);
    await page.user.type(date, "2026-11-30");
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "10");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Adjustment" }));
    await waitFor(() => expect(page.sent("POST", "/api/factory/raw-stock/adjustment")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/raw-stock/adjustment")[0]).toMatchObject({
      type: "REMOVE",
      kg: "10",
      costPerKg: "0",
      date: "2026-11-30",
    });
  });

  it("closes on Cancel without saving", async () => {
    const { page, dialog } = await openRowDialog("button-adjust-3");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("asks a non-admin for admin credentials before saving", async () => {
    const { page, dialog } = await openRowDialog("button-adjust-3", { role: "Manager" });
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "5");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Adjustment" }));
    expect(await screen.findByText(/"Adjust Stock" requires admin access/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("Deduct received stock", () => {
  it("deducts damaged stock at the source's cost", async () => {
    const { page, dialog } = await openRowDialog("button-deduct-3", {
      api: (api) => api.post("/api/factory/raw-stock/deduct-received", { ok: true }),
    });
    expect(dialog).toHaveTextContent("Local SweepAvailable to deduct: 249.5 kg");
    const confirm = within(dialog).getByRole("button", { name: "Confirm Deduction" });
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "12.25");
    await page.user.type(within(dialog).getByPlaceholderText("e.g. Waste Log #55"), "WL-9");
    await page.user.type(within(dialog).getByPlaceholderText("Reason for deduction..."), "Wet bales");
    await page.user.click(confirm);
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/raw-stock/deduct-received")).toEqual([
        { supplierId: 3, kg: "12.25", notes: "Wet bales", reference: "WL-9", costPerKg: "0.2", currencyCode: "USD" },
      ])
    );
    expect(await screen.findByText("Stock deducted successfully.")).toBeInTheDocument();
  });

  it("sends nothing for a zero quantity", async () => {
    const { page, dialog } = await openRowDialog("button-deduct-mobile-3");
    await page.user.type(within(dialog).getByPlaceholderText("0.000"), "0");
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Deduction" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Add a source to a mix batch", () => {
  it("tops up an active batch with weight from the source", async () => {
    const { page, dialog } = await openRowDialog("button-batch-3", {
      api: (api) => api.post("/api/factory/mix-batches/:id/top-up", { ok: true }),
    });
    expect(dialog).toHaveTextContent("Stock from Local Sweep — 249.5 kg free");
    const add = within(dialog).getByRole("button", { name: "Add to Batch" });
    // Completed batches cannot take more stock.
    await page.user.click(within(dialog).getByTestId("select-add-to-batch-target"));
    expect(screen.queryByRole("option", { name: /MB-2026-022/ })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "Morning blend — 500 kg @ $0.9000/kg" }));
    await page.user.type(within(dialog).getByTestId("input-add-to-batch-kg"), "80");
    expect(add).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("input-add-to-batch-cost"), "0.2");
    await page.user.click(add);
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/mix-batches/21/top-up")).toEqual([
        { supplierSources: [{ supplierId: 3, weightKg: "80" }] },
      ])
    );
    expect(await screen.findByText("Added to batch successfully.")).toBeInTheDocument();
  });

  it("keeps the dialog open when the server refuses the top-up", async () => {
    const { page, dialog } = await openRowDialog("button-batch-mobile-3", {
      api: (api) => api.post("/api/factory/mix-batches/:id/top-up", respond(400, { message: "Not enough free stock" })),
    });
    await choose(
      page,
      within(dialog).getByTestId("select-add-to-batch-target"),
      "MB-2026-021-CF — 500 kg @ $0.9000/kg"
    );
    await page.user.type(within(dialog).getByTestId("input-add-to-batch-kg"), "9999");
    await page.user.type(within(dialog).getByTestId("input-add-to-batch-cost"), "0.2");
    await page.user.click(within(dialog).getByRole("button", { name: "Add to Batch" }));
    await waitFor(() => expect(page.sent("POST", "/api/factory/mix-batches/23/top-up")).toHaveLength(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
