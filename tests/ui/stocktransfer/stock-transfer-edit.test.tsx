/**
 * Editing a saved stock transfer: the form loads the saved lines, a plain
 * quantity replaces the saved one and a signed one changes it, Update sends the voucher and the
 * transfer, and changes can be recorded and approved as revisions.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import {
  BRANCH,
  chooseDestination,
  OIL,
  RICE,
  WAREHOUSE,
  fillRow,
  openTransferForm,
  saveTransfer,
  typeQuantity,
} from "./stockTransferPage";

const VOUCHER = { id: 90, voucherDate: "2026-08-01", optional: false, voucherNumber: "TRANSFER-90" };
const SAVED = {
  id: 9,
  voucherId: 90,
  destinationLocationId: BRANCH.id,
  notes: "original",
  items: [
    { stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "5", rate: "10" },
    { stockItemId: OIL.id, sourceLocationId: WAREHOUSE.id, quantity: "2", rate: "8" },
  ],
};
const STALE = { code: "STALE_DOCUMENT", message: "Someone else saved this document after you opened it." };
const STALE_TEXT =
  "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again.";
const PENDING = {
  id: 41,
  revisionNumber: 1,
  optional: true,
  status: "pending" as const,
  sourceLocationName: WAREHOUSE.name,
  items: [
    {
      stockItemName: RICE.name,
      sourceLocationName: WAREHOUSE.name,
      originalQuantity: "5",
      delta: "-2",
      newQuantity: "3",
    },
  ],
};

function savedTransferRoutes(api: FakeApi, voucher = VOUCHER, revisions: unknown[] = []): void {
  api.get("/api/vouchers/90", voucher);
  api.get("/api/stock-transfers", [SAVED]);
  api.get("/api/stock-transfers/9/revisions", revisions);
  api.patch("/api/vouchers/90", { id: 90 });
  api.put("/api/stock-transfers/9", { id: 9 });
}

function openSaved(options: { voucher?: typeof VOUCHER; revisions?: unknown[]; api?: (api: FakeApi) => void } = {}) {
  return openTransferForm(
    { voucherIdToEdit: 90 },
    {
      route: "/vouchers?tab=transfer&edit=90",
      api: (api) => {
        savedTransferRoutes(api, options.voucher, options.revisions);
        options.api?.(api);
      },
    }
  );
}

async function loaded(): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue(OIL.name));
}

describe("Editing a stock transfer", () => {
  it("loads the saved lines, destination, date, notes and total", async () => {
    const page = openSaved();
    await loaded();
    expect(screen.getByTestId("input-item-name-0")).toHaveValue(RICE.name);
    expect(screen.getByTestId("input-source-0")).toHaveValue(WAREHOUSE.name);
    expect(screen.getByTestId("select-destination-location")).toHaveTextContent(BRANCH.name);
    expect(screen.getByTestId("input-transfer-date")).toHaveValue("2026-08-01");
    expect(screen.getByTestId("input-transfer-notes")).toHaveValue("original");
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 66");
    expect(screen.getByTestId("input-transfer-quantity-0")).toHaveAttribute("placeholder", "8 / +2 / -2");
    expect(screen.getByRole("button", { name: "Update Voucher" })).toBeEnabled();
    expect(page.writes()).toEqual([]);
  });

  it("reads +N and -N as changes to the saved quantity", async () => {
    const page = openSaved();
    await loaded();
    await typeQuantity(page, 0, "+3");
    await waitFor(() => expect(screen.getByTestId("input-transfer-quantity-0")).toHaveValue("8"));
    await typeQuantity(page, 1, "-5");
    await waitFor(() => expect(screen.getByTestId("input-transfer-quantity-1")).toHaveValue("0"));
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 80");
  });

  it("reads a quantity without a sign as the new quantity", async () => {
    const page = openSaved();
    await loaded();
    await typeQuantity(page, 0, "3");
    await waitFor(() => expect(screen.getByTestId("input-transfer-quantity-0")).toHaveValue("3"));
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 46");
  });

  it("updates the voucher and the transfer, drops zeroed lines, and returns to the daybook", async () => {
    const page = openSaved();
    await loaded();
    await typeQuantity(page, 0, "+1");
    await typeQuantity(page, 1, "-2");
    await saveTransfer(page);

    await waitFor(() => expect(page.sent("PUT", "/api/stock-transfers/9")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/90")).toEqual([
      { voucherDate: "2026-08-01", description: "original", totalAmount: "60" },
    ]);
    expect(page.sent("PUT", "/api/stock-transfers/9")).toEqual([
      {
        destinationLocationId: BRANCH.id,
        notes: "original",
        items: [{ stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "6", rate: "10" }],
      },
    ]);
    expect(await screen.findByText("Stock transfer updated successfully")).toBeInTheDocument();
    await waitFor(() => expect(page.path()).toBe("/daybook"));
  });

  it("sends the version it loaded, then the one each step returns, so a retry is not refused", async () => {
    let refuse = true;
    const page = openSaved({
      api: (api) => {
        api.get("/api/vouchers/90", { ...VOUCHER, editVersion: "loaded" });
        api.get("/api/stock-transfers", [{ ...SAVED, editVersion: "loaded" }]);
        api.patch("/api/vouchers/90", { id: 90, editVersion: "header-saved" });
        api.put("/api/stock-transfers/9", () =>
          refuse ? respond(500, { message: "Server busy" }) : { id: 9, editVersion: "lines-saved" }
        );
      },
    });
    await loaded();
    await saveTransfer(page);
    expect(await screen.findByText(/Server busy/)).toBeInTheDocument();
    refuse = false;
    await saveTransfer(page);
    await waitFor(() => expect(page.sent("PUT", "/api/stock-transfers/9")).toHaveLength(2));
    const versions = (method: "PATCH" | "PUT", path: string) =>
      page.sent(method, path).map((body) => (body as { expectedVersion?: string }).expectedVersion);
    expect(versions("PATCH", "/api/vouchers/90")).toEqual(["loaded", "header-saved"]);
    expect(versions("PUT", "/api/stock-transfers/9")).toEqual(["header-saved", "header-saved"]);
  });

  it("explains a save refused as stale and sends no lines", async () => {
    const page = openSaved({
      api: (api) => {
        api.get("/api/vouchers/90", { ...VOUCHER, editVersion: "loaded" });
        api.get("/api/stock-transfers", [{ ...SAVED, editVersion: "loaded" }]);
        api.patch("/api/vouchers/90", respond(409, STALE));
      },
    });
    await loaded();
    await saveTransfer(page);
    expect(await screen.findByText(STALE_TEXT)).toBeInTheDocument();
    expect(page.sent("PUT", "/api/stock-transfers/9")).toEqual([]);
  });

  it("does not claim one version for a header and lines of different moments", async () => {
    const page = openSaved({
      api: (api) => {
        api.get("/api/vouchers/90", { ...VOUCHER, editVersion: "older" });
        api.get("/api/stock-transfers", [{ ...SAVED, editVersion: "newer" }]);
      },
    });
    await loaded();
    await saveTransfer(page);
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/90")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/90")[0]).toMatchObject({ expectedVersion: "older+newer" });
  });

  it("finalizes an optional draft when Optional is switched off", async () => {
    const page = openSaved({
      voucher: { ...VOUCHER, optional: true },
      api: (api) => api.post("/api/vouchers/90/finalize", { id: 90 }),
    });
    await loaded();
    expect(screen.getByTestId("checkbox-transfer-optional")).toBeChecked();
    await page.user.click(screen.getByTestId("checkbox-transfer-optional"));
    await saveTransfer(page);
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/90/finalize")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/90")[0]).not.toHaveProperty("optional");
  });

  it("attaches the lines to a voucher that has no saved transfer yet", async () => {
    const page = openSaved({
      api: (api) => {
        api.get("/api/stock-transfers", []);
        api.post("/api/stock-transfers", respond(201, { id: 10 }));
      },
    });
    await screen.findByTestId("input-item-name-0");
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await saveTransfer(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers")[0]).toMatchObject({
      voucherId: 90,
      items: [{ stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "4" }],
    });
    expect(page.sent("PUT", "/api/stock-transfers/9")).toEqual([]);
  });

  it("shows the server's refusal when the update is refused and leaves the transfer alone", async () => {
    const page = openSaved({
      api: (api) => api.patch("/api/vouchers/90", respond(409, { message: "This voucher is locked" })),
    });
    await loaded();
    await typeQuantity(page, 0, "+1");
    await saveTransfer(page);

    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("This voucher is locked")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/stock-transfers/9")).toEqual([]);
    expect(page.path()).toBe("/vouchers?tab=transfer&edit=90");
  });

  it("records the changes as a revision after updating the transfer", async () => {
    const page = openSaved({
      api: (api) => api.post("/api/stock-transfers/9/revisions", respond(201, { id: 42 })),
    });
    await loaded();
    await typeQuantity(page, 0, "-2");
    await page.user.click(screen.getByTestId("button-save-transfer-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    expect(within(dialog).getByText("Rev 1")).toBeInTheDocument();
    const row = within(dialog).getByRole("row", { name: /Rice 25kg/ });
    expect(row).toHaveTextContent("Rice 25kg5-23");
    await page.user.type(within(dialog).getByLabelText("Note (optional)"), "Shop sold 2");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers/9/revisions")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers/9/revisions")[0]).toEqual({
      note: "Shop sold 2",
      optional: false,
      items: [
        {
          stockItemId: RICE.id,
          stockItemName: RICE.name,
          sourceLocationId: WAREHOUSE.id,
          sourceLocationName: WAREHOUSE.name,
          originalQuantity: 5,
          delta: -2,
          newQuantity: 3,
        },
      ],
    });
    expect(page.sent("PUT", "/api/stock-transfers/9")).toHaveLength(1);
    expect(await screen.findByText("Revision Saved")).toBeInTheDocument();
    // Staying on the transfer: a revision save does not leave for the daybook.
    expect(page.path()).toBe("/vouchers?tab=transfer&edit=90");
  });

  it("offers no revision when nothing changed", async () => {
    const page = openSaved();
    await loaded();
    await page.user.click(screen.getByTestId("button-save-transfer-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    expect(within(dialog).getByText("No differences detected compared to the saved transfer.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save Revision" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it("approves every pending revision together", async () => {
    const page = openSaved({
      revisions: [PENDING],
      api: (api) => api.post("/api/stock-transfer-revisions/41/approve", { ok: true }),
    });
    await loaded();
    await page.user.click(screen.getByRole("button", { name: /Revision History/ }));
    expect(await screen.findByText("Pending POS adjustment — awaiting admin approval")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-approve-revision-41"));
    const dialog = await screen.findByRole("dialog", { name: "Approve Revision" });
    expect(within(dialog).getByRole("row", { name: /Rice 25kg/ })).toHaveTextContent("Rice 25kg5-23");
    await page.user.click(within(dialog).getByRole("button", { name: "Approve & Apply" }));
    await waitFor(() => expect(page.sent("POST", "/api/stock-transfer-revisions/41/approve")).toHaveLength(1));
    expect(await screen.findByText("Revision approved")).toBeInTheDocument();
  });

  it("saves against the approved version after approving a revision", async () => {
    let version = "before-approval";
    const page = openSaved({
      revisions: [PENDING],
      api: (api) => {
        api.get("/api/vouchers/90", () => ({ ...VOUCHER, editVersion: version }));
        api.get("/api/stock-transfers", () => [{ ...SAVED, editVersion: version }]);
        api.post("/api/stock-transfer-revisions/41/approve", () => {
          version = "after-approval";
          return { ok: true };
        });
      },
    });
    await loaded();
    await page.user.click(screen.getByRole("button", { name: /Revision History/ }));
    await page.user.click(await screen.findByTestId("button-approve-revision-41"));
    await page.user.click(await screen.findByRole("button", { name: "Approve & Apply" }));
    expect(await screen.findByText("Revision approved")).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", "/api/stock-transfers").length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Approve Revision" })).toBeNull());
    await saveTransfer(page);
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/90")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/vouchers/90")[0]).toMatchObject({ expectedVersion: "after-approval" });
  });

  it("explains a refused approval", async () => {
    const page = openSaved({
      revisions: [PENDING],
      api: (api) =>
        api.post("/api/stock-transfer-revisions/41/approve", respond(403, { message: "Only admins can approve" })),
    });
    await loaded();
    await page.user.click(screen.getByRole("button", { name: /Revision History/ }));
    await page.user.click(await screen.findByTestId("button-approve-revision-41"));
    await page.user.click(await screen.findByRole("button", { name: "Approve & Apply" }));
    expect(await screen.findByText("Approval failed")).toBeInTheDocument();
    expect(screen.getByText("Only admins can approve")).toBeInTheDocument();
  });

  it("switches to the order view of the same voucher", async () => {
    const page = openSaved();
    await loaded();
    await page.user.click(screen.getByRole("button", { name: "Order View" }));
    expect(page.path()).toBe("/stock-transfer-order?edit=90");
  });
});
