import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import Daybook from "@/pages/daybook/Daybook";
import { CrossCompanyVoucherPreview } from "@/pages/transactionjournal/components/CrossCompanyVoucherPreview";
import { renderPage } from "../pageHarness";
import type { FakeHandler } from "../fakeApi";
import { ADMIN, daybookApi, entry, page, voucher } from "./daybookFixtures";

const item = {
  id: 12,
  stockItemId: 42,
  stockItemName: "Cotton shirts",
  stockItemCode: "SH-42",
  locationName: "Jnah store",
  quantity: "2.000",
  uom: "PCS",
};
const entries = [
  entry(1, "Cash", "0", "120"),
  entry(2, "Inventory", "85.50", "0"),
  entry(3, "Sales Returns & Allowances", "34.50", "0"),
];
const noteUrl = "/api/credit-notes/91";
const note = (voucherType: string, items = [item]) => ({ voucherId: 91, voucherType, items });

async function openNote(type: string, reply: FakeHandler, code = "JNAH") {
  const v = voucher(91, type, "120", {
    description: type === "Debit Note" ? "Debit Note for customer return" : "Counter return",
  });
  const view = renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    company: { code, specialRules: { debit_note_items: code === "JNAH" } },
    api: daybookApi(page([v]), (api) => {
      api.get("/api/vouchers/:id/view-entries", entries);
      api.get(noteUrl, reply);
    }),
  });
  await view.user.click(await screen.findByTitle("View detail"));
  const dialog = within(await screen.findByRole("dialog", { name: "Voucher Details" }));
  await dialog.findByText("Sales Returns & Allowances");
  return { view, dialog };
}

describe("Credit notes and JNAH debit notes in Voucher Details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("shows each recorded return line with its code, unit and location without changing the journal", async () => {
    const { view, dialog } = await openNote(
      "Credit Note",
      note("Credit Note", [
        item,
        {
          ...item,
          id: 13,
          locationName: "Warehouse",
          quantity: "0.125",
          uom: "KG",
          stockItemId: 43,
          stockItemName: "Wipers",
          stockItemCode: "WP-43",
        },
        { ...item, id: 14, quantity: "1.000" },
      ])
    );
    const table = await dialog.findByRole("table", { name: "Items returned" });
    const [, first, second, third] = within(table).getAllByRole("row");
    expect(first).toHaveTextContent("Cotton shirts");
    expect(first).toHaveTextContent("SH-42");
    expect(first).toHaveTextContent("Jnah store");
    expect(first).toHaveTextContent("2 PCS");
    expect(second).toHaveTextContent("Wipers");
    expect(second).toHaveTextContent("Warehouse");
    expect(second).toHaveTextContent("0.125 KG");
    expect(third).toHaveTextContent("1 PCS");
    expect(dialog.getByText("Counter return")).toBeInTheDocument();
    expect(
      within(defined(dialog.getByText("Total").closest("tr"), "dialog.getByText('Total').closest('tr')")).getAllByText(
        "$ 120"
      )
    ).toHaveLength(2);
    expect(view.api.callsTo("GET", noteUrl)[0].query.get("view")).toBe("items");
    expect(view.writes()).toEqual([]);
  });

  it("labels stock leaving on a debit note and keeps a code when the item name is missing", async () => {
    const { dialog } = await openNote("Debit Note", note("Debit Note", [{ ...item, stockItemName: "" }]));
    const table = await dialog.findByRole("table", { name: "Items issued" });
    expect(table).toHaveTextContent("SH-42");
    expect(table).toHaveTextContent("2 PCS");
    expect(dialog.getByText("Debit Note for stock issued")).toBeInTheDocument();
    expect(dialog.queryByText("Items returned")).toBeNull();
  });

  it("does not infer a quantity from amounts when a legacy note has no saved items", async () => {
    const { dialog } = await openNote("Credit Note", note("Credit Note", []));
    expect(await dialog.findByText("No items were recorded for this note.")).toBeInTheDocument();
  });

  it("rejects details for the wrong voucher and lets the user retry without losing ledger entries", async () => {
    let calls = 0;
    const { view, dialog } = await openNote("Credit Note", () =>
      calls++ ? note("Credit Note") : { ...note("Credit Note"), voucherId: 92 }
    );
    const retry = await dialog.findByRole("button", { name: "Try again" });
    expect(dialog.queryByText("Cotton shirts")).toBeNull();
    expect(dialog.getByText("Inventory")).toBeInTheDocument();
    await view.user.click(retry);
    expect(await dialog.findByText("Cotton shirts")).toBeInTheDocument();
  });

  it("shows returned items for credit notes outside JNAH", async () => {
    const { dialog } = await openNote("Credit Note", note("Credit Note"), "OTHER");
    expect(await dialog.findByRole("table", { name: "Items returned" })).toHaveTextContent("Cotton shirts");
  });

  it.each([
    ["OTHER", "Debit Note"],
    ["JNAH", "Journal"],
  ])("skips the item lookup for %s %s", async (code, type) => {
    const { view } = await openNote(type, note(type), code);
    expect(view.api.callsTo("GET", noteUrl)).toHaveLength(0);
  });

  it("uses only the authorized owner's items in All Daybook", async () => {
    const view = renderPage(
      <CrossCompanyVoucherPreview
        target={{ companyId: 17, id: 91 }}
        activeCompanyId={1}
        onClose={() => undefined}
        onOpenOwnerDaybook={() => undefined}
      />,
      {
        api: (api) =>
          api.get("/api/global/transactions/91/detail", {
            voucher: voucher(91, "Credit Note", "120", { companyId: 17 }),
            entries,
            noteItems: [item],
            transferData: null,
            revisions: [],
            entryBalances: {},
          }),
      }
    );
    expect(await screen.findByText("Cotton shirts")).toBeInTheDocument();
    expect(view.api.callsTo("GET", noteUrl)).toHaveLength(0);
  });
});
