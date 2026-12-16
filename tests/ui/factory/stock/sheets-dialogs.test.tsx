/**
 * Sheets & Sacks dialogs: add / edit an item (pieces from packs × pieces per
 * pack, value from the piece price), deduct and restock by packs or pieces,
 * each with the exact request; a nameless item sends nothing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { SHEETS_URL, openSheets, stockRow } from "./sheetsFixtures";

/** Pack and piece counts are numeric text fields; the notes field is a plain textbox. */
function numberFields(box: ReturnType<typeof within>) {
  return box.getAllByRole("textbox").filter((element: HTMLElement) => element.hasAttribute("inputmode"));
}

async function openDialog(page: RenderedPage, button: string) {
  await stockRow("Grey Sack");
  await page.user.click(screen.getByRole("button", { name: button }));
  return within(await screen.findByRole("dialog"));
}

function summary(box: ReturnType<typeof within>, label: string): string {
  return box.getByText(label).nextElementSibling?.textContent ?? "";
}

describe("Sheets and sacks item form", () => {
  it("adds an item with pieces worked out from packs", async () => {
    const page = openSheets({ api: (api) => api.post(SHEETS_URL, { id: 9 }) });
    await stockRow("Grey Sack");
    await page.user.click(screen.getByTestId("button-add-item"));
    const box = within(await screen.findByRole("dialog", { name: "Add Item" }));
    // A name is required: the button stays disabled and the field says why once it is left.
    expect(box.getByRole("button", { name: "Add Item" })).toBeDisabled();
    await page.user.click(box.getByLabelText(/^Name/));
    await page.user.tab();
    expect(await box.findByText("Name is required")).toBeInTheDocument();
    expect(box.getByLabelText(/^Name/)).toHaveAttribute("aria-invalid", "true");
    expect(page.writes()).toEqual([]);

    await choose(page, box.getByRole("combobox", { name: "Type" }), "Sack");
    await page.user.type(box.getByLabelText(/^Name/), "  Woven Sack  ");
    await page.user.type(box.getByLabelText("Qty (packs)"), "4");
    await page.user.type(box.getByLabelText("# / Pack (pcs)"), "250");
    await page.user.type(box.getByLabelText("Price per piece ($)"), "0.125");
    expect(summary(box, "Total pcs")).toBe("1,000");
    expect(summary(box, "Total value")).toBe("$125.00");
    await page.user.click(box.getByRole("button", { name: "Green" }));
    expect(box.getByRole("button", { name: "Green" })).toHaveAttribute("aria-pressed", "true");
    await page.user.type(box.getByLabelText("Notes"), " Bay 3 ");
    await page.user.click(box.getByRole("button", { name: "Add Item" }));

    await waitFor(() =>
      expect(page.sent("POST", SHEETS_URL)).toEqual([
        {
          type: "Sack",
          name: "Woven Sack",
          size: null,
          quantity: 1000,
          packQty: 4,
          pcsPerPack: 250,
          unitPrice: 0.125,
          rowColor: "#27ae60",
          notes: "Bay 3",
        },
      ])
    );
    expect(await screen.findByText("Item added")).toBeInTheDocument();
  });

  it("updates an existing item and shows a refused save", async () => {
    const page = openSheets({ api: (api) => api.patch(SHEETS_URL + "/:id", respond(422, { message: "Name taken" })) });
    await stockRow("Grey Sack");
    await page.user.click(screen.getByRole("button", { name: "Edit Purple Sheet 50kg" }));
    const box = within(await screen.findByRole("dialog", { name: "Edit Item" }));
    expect(summary(box, "Total pcs")).toBe("1,200");
    expect(summary(box, "Total value")).toBe("$300.00");
    expect(box.getByText("Purple")).toBeInTheDocument();
    await page.user.clear(box.getByLabelText("Qty (packs)"));
    await page.user.type(box.getByLabelText("Qty (packs)"), "10");
    await page.user.click(box.getByRole("button", { name: "None" }));
    await page.user.click(box.getByRole("button", { name: "Update" }));

    await waitFor(() =>
      expect(page.sent("PATCH", SHEETS_URL + "/1")).toEqual([
        {
          type: "Sheet",
          name: "Purple Sheet 50kg",
          size: "50kg",
          quantity: 1000,
          packQty: 10,
          pcsPerPack: 100,
          unitPrice: 0.25,
          rowColor: null,
          notes: "Top shelf",
        },
      ])
    );
    expect(await screen.findByText("Name taken")).toBeInTheDocument();
    await page.user.click(box.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("Sheets and sacks deduct and restock", () => {
  it("deducts whole packs and shows what remains", async () => {
    const page = openSheets({ api: (api) => api.patch(SHEETS_URL + "/:id/deduct", { ok: true }) });
    const box = await openDialog(page, "Deduct Purple Sheet 50kg");
    expect(summary(box, "Current stock")).toBe("1,200 pcs");
    const [packs, pieces] = numberFields(box);
    await page.user.type(packs, "3");
    expect(pieces).toHaveValue("300");
    expect(summary(box, "Remaining after deduction")).toBe("900 pcs");
    await page.user.type(box.getByPlaceholderText("e.g. Used in production batch #42"), "Batch 7");
    await page.user.click(box.getByRole("button", { name: "Deduct 300 pcs" }));
    await waitFor(() =>
      expect(page.sent("PATCH", SHEETS_URL + "/1/deduct")).toEqual([{ pieces: 300, packs: 3, notes: "Batch 7" }])
    );
    expect(await screen.findByText("300 pcs removed from Purple Sheet 50kg")).toBeInTheDocument();
  });

  it("deducts loose pieces, never below zero on screen, and reports a refusal", async () => {
    const page = openSheets({
      api: (api) => api.patch(SHEETS_URL + "/:id/deduct", respond(409, { message: "Not enough stock" })),
    });
    const box = await openDialog(page, "Deduct Grey Sack");
    expect(box.getByRole("button", { name: /^Deduct/ })).toBeDisabled();
    await page.user.type(numberFields(box)[0], "450");
    expect(summary(box, "Remaining after deduction")).toBe("0 pcs");
    await page.user.click(box.getByRole("button", { name: "Deduct 450 pcs" }));
    await waitFor(() =>
      expect(page.sent("PATCH", SHEETS_URL + "/2/deduct")).toEqual([{ pieces: 450, packs: null, notes: null }])
    );
    expect(await screen.findByText("Not enough stock")).toBeInTheDocument();
  });

  it("restocks by packs or switches to loose pieces", async () => {
    const page = openSheets({ api: (api) => api.patch(SHEETS_URL + "/:id/restock", { ok: true }) });
    const box = await openDialog(page, "Add Stock Purple Sheet 50kg");
    const [packs, pieces] = numberFields(box);
    await page.user.type(packs, "2");
    expect(summary(box, "New total after add")).toBe("1,400 pcs");
    expect(pieces).toHaveAttribute("readonly");
    await page.user.clear(packs);
    await page.user.type(pieces, "35");
    expect(summary(box, "New total after add")).toBe("1,235 pcs");
    await page.user.type(box.getByPlaceholderText("e.g. New delivery from supplier"), "Supplier drop");
    await page.user.click(box.getByRole("button", { name: "Add 35 pcs" }));
    await waitFor(() =>
      expect(page.sent("PATCH", SHEETS_URL + "/1/restock")).toEqual([
        { pieces: 35, packs: null, notes: "Supplier drop" },
      ])
    );
    expect(await screen.findByText("35 pcs added to Purple Sheet 50kg")).toBeInTheDocument();
  });

  it("reports a refused restock and cancels without sending", async () => {
    const page = openSheets({
      api: (api) => api.patch(SHEETS_URL + "/:id/restock", respond(500, { message: "Ledger closed" })),
    });
    const box = await openDialog(page, "Add Stock Grey Sack");
    expect(box.getByRole("button", { name: "Add Stock" })).toBeDisabled();
    await page.user.type(numberFields(box)[0], "5");
    await page.user.click(box.getByRole("button", { name: "Add 5 pcs" }));
    expect(await screen.findByText("Ledger closed")).toBeInTheDocument();
    await page.user.click(box.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
