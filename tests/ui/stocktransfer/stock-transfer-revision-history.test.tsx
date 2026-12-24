/** The revision history of a saved transfer: what each state shows, approving several, and saves that go wrong. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StockTransferFormProps } from "@/pages/vouchers/stocktransferform/types";
import { respond, type RenderPageOptions } from "../pageHarness";
import {
  BRANCH,
  OIL,
  RICE,
  WAREHOUSE,
  chooseDestination,
  fillRow,
  openTransferForm,
  saveTransfer,
  typeQuantity,
} from "./stockTransferPage";

const line = (stockItemName: string, originalQuantity: string, delta: string, newQuantity: string) => ({
  stockItemName,
  sourceLocationName: WAREHOUSE.name,
  originalQuantity,
  delta,
  newQuantity,
});
const revision = (id: number, more: object) => ({ id, revisionNumber: id, optional: false, items: [], ...more });

function open(revisions: unknown[], api?: RenderPageOptions["api"], props: Partial<StockTransferFormProps> = {}) {
  return openTransferForm(
    { voucherIdToEdit: 90, ...props },
    {
      route: "/vouchers?tab=transfer&edit=90",
      api: (a) => {
        a.get("/api/vouchers/90", { id: 90, voucherDate: "2026-08-01", optional: false, voucherNumber: "TRANSFER-90" });
        a.get("/api/stock-transfers", [
          {
            id: 9,
            voucherId: 90,
            destinationLocationId: BRANCH.id,
            notes: "original",
            items: [
              { stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "5", rate: "10" },
              { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2", rate: "8" },
            ],
          },
        ]);
        a.get("/api/stock-transfers/9/revisions", revisions);
        a.patch("/api/vouchers/90", { id: 90 });
        a.put("/api/stock-transfers/9", { id: 9 });
        api?.(a);
      },
    }
  );
}
async function history(page: ReturnType<typeof open>) {
  await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue(OIL.name));
  await page.user.click(screen.getByRole("button", { name: /Revision History/ }));
}

describe("revision history", () => {
  it("shows each revision's state, dates, reason and changed lines", async () => {
    const page = open([
      revision(1, {
        revisionDate: "2026-08-02T09:00:00",
        reviewedAt: "2026-08-03T09:00:00",
        note: "Recount",
        destinationLocationName: BRANCH.name,
        items: [line(RICE.name, "5", "1", "6"), line(OIL.name, "2", "0", "2")],
      }),
      revision(2, { status: "rejected", rejectionReason: "Wrong shop", sourceLocationName: WAREHOUSE.name }),
      revision(3, { status: "superseded" }),
      revision(4, { status: "cancelled" }),
    ]);
    await history(page);
    const card = async (label: string) => (await screen.findByText(label)).closest<HTMLElement>("div.border");
    const first = await card("Rev 1");
    expect(first).toHaveTextContent('Approved2026-08-02"Recount"');
    expect(first).toHaveTextContent(`${WAREHOUSE.name} → ${BRANCH.name}`);
    expect(first).toHaveTextContent("Reviewed 2026-08-03");
    expect(first).toHaveTextContent(RICE.name);
    expect(first).not.toHaveTextContent(OIL.name);
    expect(await card("Rev 2")).toHaveTextContent("Reason: Wrong shop");
    expect(await card("Rev 3")).toHaveTextContent("SupersededUnknown → Unknown");
    expect(await card("Rev 4")).toHaveTextContent("Cancelled");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /Revision History/ }));
    expect(screen.queryByText("Rev 4")).toBeNull();
  });

  it("says when there are none", async () => {
    const page = open([]);
    await history(page);
    expect(screen.getByText("No revisions yet")).toBeInTheDocument();
  });

  it("previews every waiting revision before approving them together, and can be cancelled", async () => {
    const pending = { status: "pending", optional: true };
    const page = open([
      revision(5, { ...pending, items: [line(RICE.name, "5", "-2", "3")], sourceLocationName: WAREHOUSE.name }),
      revision(6, { ...pending, items: [line(OIL.name, "2", "4", "6"), line(RICE.name, "3", "0", "3")] }),
    ]);
    await history(page);
    await page.user.click(await screen.findByTestId("button-approve-revision-5"));
    const dialog = await screen.findByRole("dialog", { name: "Approve 2 Revisions" });
    expect(within(dialog).getByText(`Rev 5 · ${WAREHOUSE.name}`)).toBeInTheDocument();
    expect(within(dialog).getByRole("row", { name: /Oil 5L/ })).toHaveTextContent("2+46");
    expect(within(dialog).getAllByRole("row", { name: /Rice 25kg/ })).toHaveLength(1);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});

describe("saving a revision", () => {
  async function submit(page: ReturnType<typeof open>) {
    await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue(OIL.name));
    await typeQuantity(page, 0, "+3");
    await page.user.click(screen.getByTestId("button-save-transfer-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));
  }

  it("that the server refuses says so and keeps the dialog", async () => {
    const page = open([], (a) =>
      a.post("/api/stock-transfers/9/revisions", respond(409, { message: "Period closed" }))
    );
    await submit(page);
    expect(await screen.findByText("Period closed")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Save as Revision" })).toBeInTheDocument();
    expect(page.sent("PUT", "/api/stock-transfers/9")).toHaveLength(1);
  });

  it("from a point of sale only asks for a review and leaves the transfer as it is", async () => {
    const page = open([], (a) => a.post("/api/stock-transfers/9/revisions", respond(201, { id: 1 })), { isPOS: true });
    await submit(page);
    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers/9/revisions")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers/9/revisions")[0]).toMatchObject({
      note: null,
      optional: true,
      items: [{ stockItemId: RICE.id, delta: 3, newQuantity: 8 }],
    });
    expect(page.sent("PUT", "/api/stock-transfers/9")).toEqual([]);
    expect(page.sent("PATCH", "/api/vouchers/90")).toEqual([]);
  });
});

describe("a transfer line without a rate", () => {
  it.each([
    ["takes the source's average rate when that is known by then", "12.50", "12.50"],
    ["is sent at zero when the source still has none", null, "0"],
  ])("%s", async (_case, averageRate, rate) => {
    const stock = { stockItemId: RICE.id, stockItemName: RICE.name, stockItemCode: RICE.code, quantity: "40" };
    const page = openTransferForm(
      {},
      {
        api: (a) => {
          a.get("/api/locations/:id/inventory", [stock]);
          a.post("/api/stock-transfers", { id: 1 });
          a.post("/api/vouchers", { id: 2 });
        },
      }
    );
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "2");
    page.api.get("/api/locations/:id/inventory", [{ ...stock, averageRate }]);
    await saveTransfer(page);
    await waitFor(() => expect(page.writes().at(-1)?.body).toMatchObject({ items: [{ quantity: "2", rate }] }));
  });

  it("is sent at zero when the source's stock cannot be read", async () => {
    const page = openTransferForm(
      {},
      {
        api: (a) => {
          a.get("/api/locations/:id/inventory", [
            { stockItemId: RICE.id, stockItemName: RICE.name, stockItemCode: RICE.code, quantity: "40" },
          ]);
          a.post("/api/stock-transfers", { id: 1 });
          a.post("/api/vouchers", { id: 2 });
        },
      }
    );
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "2");
    page.api.get("/api/locations/:id/inventory", respond(500, { message: "Not available" }));
    await saveTransfer(page);
    await waitFor(() => expect(page.writes().at(-1)?.body).toMatchObject({ items: [{ quantity: "2", rate: "0" }] }));
  });
});
