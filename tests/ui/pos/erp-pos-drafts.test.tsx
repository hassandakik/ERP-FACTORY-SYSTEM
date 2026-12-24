/**
 * ERP POS saved drafts: the list, opening one back into the sale, updating it
 * and deleting it. A draft keeps the currency it was typed in.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PosDraftSummary } from "@/pages/pos/pos-components/posTypes";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { openErpPos, OTHER_SHOP, pickItem, setCell, SHOP } from "./erpPosPage";

const DRAFT = "/api/pos/drafts/:id";
const YESTERDAY = "2026-06-14T09:00:00.000Z";
const summary = (fields: Partial<PosDraftSummary> = {}): PosDraftSummary => ({
  id: 55,
  currencyCode: "USD",
  updatedAt: YESTERDAY,
  itemCount: 2,
  totalQty: "3.5",
  totalAmount: "145",
  ...fields,
});
const fullDraft = (fields: Partial<PosDraftSummary> = {}): PosDraftSummary => ({
  ...summary(),
  notes: "Deliver after 5",
  items: [
    {
      stockItemId: 1,
      stockItemName: "Rice 25kg",
      stockItemCode: "C1",
      quantity: "3",
      rate: "30.000000",
      amount: "90.00",
    },
    { stockItemId: 99, stockItemName: "Salt", quantity: "1", rate: "55.000000", amount: "55.00" },
  ],
  ...fields,
});

function openWithDrafts(drafts: PosDraftSummary[], options: RenderPageOptions & { withCurrencyToggle?: boolean } = {}) {
  return openErpPos({
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/pos/drafts", () => drafts);
      api.get(DRAFT, fullDraft());
      options.api?.(api);
    },
  });
}
async function openDialog(page: RenderedPage, count: number) {
  await page.user.click(await screen.findByRole("button", { name: `Saved Drafts (${count})` }));
  return screen.findByRole("alertdialog", { name: "Drafts" });
}
const quantity = (line: number) => screen.findByRole("spinbutton", { name: `Qty, line ${line}` });

describe("ERP POS saved drafts", () => {
  it("sums up each draft", async () => {
    const page = openWithDrafts([
      summary(),
      summary({ id: 56, itemCount: 1, totalQty: "4", totalAmount: "80" }),
      summary({ id: 57, itemCount: 0 }),
    ]);
    const dialog = await openDialog(page, 3);
    expect(dialog).toHaveTextContent("You have 3 unsaved transaction drafts for this location.");
    expect(dialog).toHaveTextContent("2 items · 3.50 qty");
    expect(dialog).toHaveTextContent("Total: $145");
    expect(dialog).toHaveTextContent("1 item · 4 qty");
    expect(dialog).toHaveTextContent("Empty draft");
    await page.user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("puts an opened draft back on the screen and saves later changes into it", async () => {
    const page = openWithDrafts([summary()], {
      api: (api) => {
        api.patch(DRAFT, { id: 55 });
      },
    });
    await openDialog(page, 1);
    await page.user.click(screen.getByTestId("button-load-draft-55"));
    expect(await screen.findByText("Transaction has been loaded from draft")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await quantity(1)).toHaveValue(3);
    expect(screen.getByRole("combobox", { name: "Item, line 2" })).toHaveValue("Salt");
    expect(screen.getByRole("combobox", { name: "Item, line 3" })).toHaveValue("");

    await setCell(page, "Qty, line 1", "4");
    await page.user.click(screen.getByTestId("button-pos-options"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Update Draft" }));
    await waitFor(() => expect(page.sent("PATCH", DRAFT).length).toBeGreaterThan(0));
    expect(page.sent("PATCH", DRAFT)[0]).toEqual({
      locationId: SHOP.id,
      paymentAccountType: "cash",
      paymentAccountId: null,
      isCreditSale: false,
      notes: "Deliver after 5",
      currencyCode: "USD",
      exchangeRate: null,
      items: [
        { stockItemId: 1, quantity: "4", rate: "30.000000", amount: "120.00" },
        { stockItemId: 99, quantity: "1", rate: "55.000000", amount: "55.00" },
      ],
    });
  });

  it("restores the customer of a credit draft", async () => {
    const page = openWithDrafts([summary()], {
      api: (api) => {
        api.get(DRAFT, fullDraft({ isCreditSale: true, paymentAccountType: "credit", paymentAccountId: 61 }));
      },
    });
    const dialog = await openDialog(page, 1);
    await page.user.click(within(dialog).getByRole("button", { name: /2 items/ }));
    expect((await screen.findAllByText(/Ahmed Traders/)).length).toBeGreaterThan(0);
  });

  it.each([
    ["cannot be read", respond(500, { message: "boom" }), "Failed to load draft"],
    [
      "has a broken line",
      fullDraft({ items: [{ stockItemId: 1, quantity: "0", rate: "3" }] }),
      "Invalid draft quantity.",
    ],
  ])("leaves the sale alone when the draft %s", async (_, reply, reason) => {
    const page = openWithDrafts([summary()], {
      api: (api) => {
        api.get(DRAFT, reply);
      },
    });
    await pickItem(page, 0, "Rice");
    await openDialog(page, 1);
    await page.user.click(screen.getByTestId("button-load-draft-55"));
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog", { name: "Drafts" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-drafts"));
    expect(screen.getByRole("combobox", { name: "Item, line 1" })).toHaveValue("Rice 25kg");
  });

  it("does not put a draft on another shop's sale", async () => {
    let release: () => void = () => undefined;
    const page = openWithDrafts([summary()], {
      api: (api) => {
        api.get(DRAFT, async () => {
          await new Promise<void>((resolve) => (release = resolve));
          return fullDraft();
        });
      },
    });
    await openDialog(page, 1);
    await page.user.click(screen.getByTestId("button-load-draft-55"));
    // A second draft cannot be opened over one still loading.
    await page.user.click(screen.getByTestId("button-load-draft-55"));
    expect(await screen.findByText("Draft save in progress")).toBeInTheDocument();
    page.setLocation(OTHER_SHOP);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/locations/8/inventory").length).toBeGreaterThan(0));
    release();
    expect(await screen.findByText("The location changed while loading this draft.")).toBeInTheDocument();
  });

  it("deletes a draft only after confirmation", async () => {
    const drafts = [summary()];
    const page = openWithDrafts(drafts, {
      api: (api) => {
        api.delete(DRAFT, () => {
          drafts.length = 0;
          return { message: "Draft deleted" };
        });
      },
    });
    await openDialog(page, 1);
    const remove = screen.getByTestId("button-delete-draft-55");
    await page.user.click(remove);
    const cancel = (await screen.findAllByRole("button", { name: "Cancel" })).at(-1);
    if (!cancel) throw new Error("no confirmation");
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull());
    expect(page.writes()).toEqual([]);
    fireEvent.click(remove);
    const confirm = (await screen.findAllByRole("alertdialog")).at(-1);
    if (!confirm) throw new Error("no confirmation");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(page.sent("DELETE", DRAFT)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId("button-delete-draft-55")).toBeNull());
  });

  it("lets a view-only till look but not change", async () => {
    const page = openWithDrafts([summary()], { user: { posViewOnly: true } });
    await openDialog(page, 1);
    expect(screen.getByTestId("button-load-draft-55")).toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-draft-55")).toBeNull();
    await page.user.click(screen.getByTestId("button-close-drafts"));
    await page.user.click(screen.getByTestId("button-pos-options"));
    expect(screen.queryByRole("menuitem", { name: "Update Draft" })).toBeNull();
    await page.user.keyboard("{Escape}");
  });
});

describe("ERP POS drafts in a two-currency shop", () => {
  const currency = { base: "USD", display: "CFA", rate: 600 };

  it("asks which currency an old draft was typed in before opening it", async () => {
    const page = openWithDrafts([summary({ currencyCode: null })], {
      currency,
      api: (api) => {
        api.get(DRAFT, fullDraft({ currencyCode: null }));
      },
    });
    const dialog = await openDialog(page, 1);
    expect(dialog).toHaveTextContent("Total: 145.00 (currency unrecorded)");
    expect(screen.queryByTestId("button-load-draft-55")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Open as USD" }));
    expect(await quantity(1)).toHaveValue(3);
    expect(screen.getByRole("spinbutton", { name: "Rate, line 1" })).toHaveValue(30);
  });

  it("shows an estimate beside the original total and converts the lines on opening", async () => {
    const page = openWithDrafts([summary()], { currency: { ...currency, selected: "CFA" } });
    const dialog = await openDialog(page, 1);
    expect(dialog).toHaveTextContent(/Total: .*87,000.*approx\. · \$145/);
    await page.user.click(screen.getByTestId("button-load-draft-55"));
    await quantity(1);
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Rate, line 1" })).toHaveValue(18000));
  });
});
