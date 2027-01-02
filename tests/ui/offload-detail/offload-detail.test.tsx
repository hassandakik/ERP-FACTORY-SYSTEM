/** One offload: what it received and cost, putting it on hold, reversing it and correcting its cost. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import OffloadDetail from "@/pages/offload-detail/OffloadDetail";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const offload = (over: Partial<OffloadDetailData> = {}): OffloadDetailData => ({
  id: 12,
  companyId: 1,
  containerId: 42,
  containerNumber: "MSKU42",
  locationId: 3,
  locationName: "Main Warehouse",
  duties: "100.00",
  officeCharges: "20.00",
  transferCharges: "0.00",
  transportFees: "30.00",
  totalCharges: "150.00",
  totalBales: "30.000",
  additionalCostPerBale: "5.00",
  offloadedAt: "2026-03-20T00:00:00.000Z",
  containerChargesTotal: "0.00",
  optional: false,
  items: [
    {
      id: 2,
      stockItemId: 6,
      stockItemName: "Shirts",
      stockItemCode: "S1",
      quantity: "20.000",
      rate: "10.50",
      totalValue: "210.00",
    },
    {
      id: 1,
      stockItemId: 5,
      stockItemName: "Bags",
      stockItemCode: "B1",
      quantity: "10.000",
      rate: "7.00",
      totalValue: "70.00",
    },
  ],
  poCharges: { freight: 0, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0, total: 0 },
  additionalCharges: [
    { id: 1, chargeType: "Freight", amount: "60.00" },
    { id: 2, chargeType: "Discount", amount: "0.00" },
  ],
  ...over,
});
const live = (over: Partial<NonNullable<OffloadDetailData["liveCharges"]>> = {}) => ({
  duties: 100,
  officeCharges: 20,
  transportFees: 45,
  transferCharges: 0,
  additionalCharges: 10,
  totalOffloadCharges: 175,
  totalAllCharges: 175,
  additionalCostPerBale: 5.83,
  hasVouchers: true,
  ...over,
});

async function openOffload(body: object | null = offload(), options: RenderPageOptions & { id?: string } = {}) {
  const id = options.id ?? "12";
  const page = renderPage(<OffloadDetail />, {
    route: `/offloads/${id}`,
    path: "/offloads/:id",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(`/api/offloads/${id}`, body);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("button", { name: /Open Container|Go Back/ }, { timeout: 8000 });
  return page;
}
const cells = (name: RegExp) => screen.getByRole("row", { name });

describe("what an offload shows", () => {
  it("adds container charges to the local ones and spreads them over the bales", async () => {
    const page = await openOffload();
    expect(screen.getByText(/20\/03\/2026/)).toHaveTextContent("20/03/2026 — Main Warehouse");
    const items = screen.getAllByRole("row", { name: /^(Bags|Shirts)/ });
    expect(items.map((row) => row.textContent)).toEqual(["Bags10$7$70", "Shirts20$10.50$210"]);
    expect(cells(/^Duties/)).toHaveTextContent("$100");
    expect(cells(/^Transport Fees/)).toHaveTextContent("$30");
    expect(screen.queryByRole("row", { name: /^(Transfer Charges|Discount)/ })).toBeNull();
    expect(cells(/^Freight/)).toHaveTextContent("$60");
    expect(cells(/^Total Charges/i)).toHaveTextContent("$210");
    expect(cells(/^Cost \/ Bale/)).toHaveTextContent("$7 / bale");
    await page.user.click(screen.getByTestId("button-goto-container"));
    expect(page.path()).toBe("/containers/42");
  });

  it("prefers what the vouchers say now, and marks what changed since", async () => {
    await openOffload(offload({ liveCharges: live(), netTotalBales: "28.000", managementCostDelta: "12.50" }));
    expect(screen.getByText("Vouchers updated since offload")).toBeInTheDocument();
    expect(cells(/^Transport Fees/)).toHaveTextContent("Transport Feesupdated$45");
    expect(cells(/^Duties/)).toHaveTextContent("Duties$100");
    expect(cells(/^Additional Charges/)).toHaveTextContent("live$10");
    expect(cells(/^Total Charges/i)).toHaveTextContent("$235");
    expect(screen.getByText(/28 net/)).toHaveTextContent("28 net / 30");
    expect(screen.getByText(/^Current landed-cost adjustment/)).toHaveTextContent("USD 12.50");
  });

  it("lists the local charge rows a linked receipt posted, with its journal", async () => {
    const page = await openOffload(
      offload({
        linkedReceipt: true,
        receiptJournalId: 77,
        linkedReceiptCorrectionAvailable: true,
        liveLandedValue: "300.00",
        totalBales: "0",
        liveCharges: live({ localRows: [{ id: 9, chargeType: "Crane", amount: "10.00" }] }),
      }),
      {
        api: (api) =>
          api.get("/api/vouchers/77/view-entries", [
            { id: 1, accountName: "Stock", debitAmount: "300.00", creditAmount: null },
            { id: 2, accountName: null, debitAmount: null, creditAmount: "300.00" },
          ]),
      }
    );
    expect(cells(/^Crane/)).toHaveTextContent("$10");
    expect(screen.queryByRole("row", { name: /^Additional Charges/ })).toBeNull();
    expect(cells(/^Cost \/ Bale/)).toHaveTextContent("$0 / bale");
    expect(screen.getByText(/^Linked goods receipt\. Corrections keep/)).toBeInTheDocument();
    expect(screen.getByText(/^Current landed total/)).toHaveTextContent("$300");
    expect(page.api.callsTo("GET", "/api/vouchers/77/view-entries")).toEqual([]);
    const details = screen.getByText("Offload accounting journal").closest("details");
    if (!details) throw new Error("the journal is not folded");
    details.open = true;
    fireEvent(details, new Event("toggle", { bubbles: false }));
    const journal = within(await screen.findByRole("table", { name: "Offload accounting journal" }));
    expect(journal.getByRole("row", { name: /^Stock/ })).toHaveTextContent("Stock$300.00$0.00");
    expect(journal.getByRole("row", { name: /^Account entry/ })).toHaveTextContent("$0.00$300.00");
  });

  it.each([
    [{ optional: true, linkedReceiptHold: true }, /suspended \(on hold\)/],
    [{ optional: true }, /^This linked receipt is suspended\. Its container is back/],
    [{}, /not active yet/],
  ])("says what state a linked receipt is in: %j", async (state, text) => {
    await openOffload(offload({ linkedReceipt: true, ...state }));
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("says when it cannot be loaded or does not exist", async () => {
    const page = await openOffload(respond(403, { message: "No access" }));
    expect(screen.getByText("Could not load offload #12")).toBeInTheDocument();
    page.unmount();
    const missing = await openOffload(null);
    expect(screen.getByText("Offload #12 not found.")).toBeInTheDocument();
    missing.unmount();
  }, 20000);

  it("exports the received items", async () => {
    const downloads = captureDownloads();
    const page = await openOffload();
    await page.user.click(screen.getByRole("button", { name: /Export/ }));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.files).toHaveLength(1), { timeout: 15000 });
    const { read } = await import("@/lib/excelHelper");
    const book = await read(await downloads.files[0].blob.arrayBuffer(), { type: "array" });
    const text = JSON.stringify(book.Sheets["Stock Items"].getSheetValues());
    expect(text).toContain("Shirts");
    expect(text).toContain("280");
    downloads.restore();
  }, 25000);
});

describe("putting an offload on hold", () => {
  const TOGGLE = "/api/offloads/12/toggle-optional";

  it("states the wanted state rather than flipping, and reports a refusal", async () => {
    const page = await openOffload(offload(), {
      api: (api) => api.post(TOGGLE, respond(409, { message: "Stock was already sold" })),
    });
    const press = async () => {
      await page.user.click(screen.getByTestId("button-toggle-optional"));
      return within(await screen.findByRole("alertdialog"));
    };
    let dialog = await press();
    expect(dialog.getByText(/^This will remove all 30 bales/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    dialog = await press();
    await page.user.click(dialog.getByRole("button", { name: "Suspend" }));
    expect(await screen.findByText("Stock was already sold")).toBeInTheDocument();
    page.api.post(TOGGLE, { optional: true, message: "30 bales removed" });
    page.api.get("/api/offloads/12", offload({ optional: true }));
    dialog = await press();
    await page.user.click(dialog.getByRole("button", { name: "Suspend" }));
    expect(await screen.findByText("Suspended")).toBeInTheDocument();
    page.api.post(TOGGLE, { optional: false, message: "30 bales restored" });
    dialog = await press();
    await page.user.click(dialog.getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("30 bales restored")).toBeInTheDocument();
    expect(page.sent("POST", TOGGLE)).toMatchObject([{ optional: true }, { optional: true }, { optional: false }]);
  });

  it("is not offered to a reader", async () => {
    await openOffload(offload(), { role: "View Only" });
    expect(screen.queryByTestId("button-toggle-optional")).toBeNull();
  });
});

describe("correcting a locked landed cost", () => {
  const locked = offload({
    managementCostCorrection: {
      charges: [
        { id: 71, number: "JV-71", amount: "100.00", revision: 2 },
        { id: 72, number: "JV-72", amount: "30.00", revision: 0 },
      ],
      stock: [
        {
          stockItemId: 5,
          code: "B1",
          name: "Bags",
          received: "10",
          locationId: 3,
          locationName: "Main Warehouse",
          available: "4",
        },
        {
          stockItemId: 6,
          code: "S1",
          name: "Shirts",
          received: "20",
          locationId: 3,
          locationName: "Main Warehouse",
          available: "9",
        },
        {
          stockItemId: 7,
          code: "X1",
          name: "Gone",
          received: "1",
          locationId: null,
          locationName: null,
          available: null,
        },
      ],
      history: [],
    },
  });
  const POST = "/api/offloads/12/toggle-optional";

  it("posts the corrected charge with the counted units after two checks", async () => {
    const page = await openOffload(locked, {
      api: (api) => api.post(POST, respond(409, { message: "Charge was changed meanwhile" })),
    });
    expect(screen.queryByTestId("button-toggle-optional")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /Correct locked landed cost/i }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByText(/Gone/)).toBeNull();
    await page.user.click(dialog.getByRole("button", { name: "Post correction" }));
    expect((await dialog.findAllByText("Select the original charge voucher.")).length).toBeGreaterThan(0);
    await choose(page, dialog.getByRole("combobox", { name: /Original charge voucher/ }), /JV-71/);
    const amount = dialog.getByRole("textbox", { name: /Correct charge/ });
    expect(amount).toHaveValue("100.00");
    const checked = dialog.getByRole("checkbox", { name: /^I have verified/ });
    await page.user.click(checked);
    // Any later change needs a fresh verification.
    await fill(amount, "112.5");
    expect(checked).not.toBeChecked();
    await fill(dialog.getAllByRole("textbox", { name: "Verified remaining units" })[0], "4");
    await fill(dialog.getByRole("textbox", { name: /^Reason/ }), "Late duty invoice");
    await page.user.click(checked);
    await page.user.click(dialog.getByRole("button", { name: "Post correction" }));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(dialog.getByRole("button", { name: "Post correction" }));
    await answer(page, "Confirm");
    expect(await screen.findByText("Charge was changed meanwhile")).toBeInTheDocument();
    page.api.post(POST, { changed: true, stockDelta: "5.42", soldDelta: "7.08" });
    await page.user.click(dialog.getByRole("button", { name: "Post correction" }));
    await answer(page, "Confirm");
    expect(await screen.findByText("Stock: USD 5.42; sold cost: USD 7.08")).toBeInTheDocument();
    expect(page.sent("POST", POST).at(-1)).toMatchObject({
      managementCostCorrection: {
        voucherId: 71,
        newAmount: "112.5",
        expectedRevision: 2,
        reason: "Late duty invoice",
        allocations: [
          { stockItemId: 5, locationId: 3, quantity: "4" },
          { stockItemId: 6, locationId: 3, quantity: "0" },
        ],
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }, 15000);
});

describe("reversing a Golden Coast offload", () => {
  const golden = offload({
    id: -2147483657,
    goldenCoastOffload: true,
    postedLandedValue: "275.00",
    receiptJournalId: null,
  });
  const REVERSE = "/api/sp/offloads/9/reverse";

  it("reverses on the offload date after confirmation", async () => {
    const page = await openOffload(golden, {
      id: "-2147483657",
      role: "Admin",
      api: (api) => api.post(REVERSE, respond(409, { message: "Stock was already sold" })),
    });
    expect(screen.getByText(/^Golden Coast goods receipt/)).toBeInTheDocument();
    const press = () => page.user.click(screen.getByTestId("button-reverse-golden-coast-offload"));
    await press();
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await press();
    await answer(page, "Reverse Offload");
    expect(await screen.findByText("Stock was already sold")).toBeInTheDocument();
    page.api.post(REVERSE, { success: true, heldSales: { suspended: 2, leftPosted: 1 } });
    await press();
    await answer(page, "Reverse Offload");
    await waitFor(() => expect(page.path()).toBe("/tracking"));
    // The till sales of the container's stock: two stopped counting, one could not be changed.
    expect(
      await screen.findByText(
        /^2 POS sales of this container's stock were made optional and no longer count\. .* 1 POS sale of this container's stock could not be made optional and still counts\. Review it\.$/
      )
    ).toBeInTheDocument();
    const [first, second] = page.sent("POST", REVERSE);
    expect(second).toMatchObject({
      confirmation: "REVERSE SP OFFLOAD",
      reversalDate: "2026-03-20",
      reason: "Reverse Golden Coast offload from offload detail",
    });
    expect(first).toMatchObject({ reversalDate: "2026-03-20" });
  });

  it("is only offered to an administrator", async () => {
    await openOffload(golden, { id: "-2147483657", role: "Manager" });
    expect(screen.queryByTestId("button-reverse-golden-coast-offload")).toBeNull();
    expect(screen.queryByTestId("button-toggle-optional")).toBeNull();
  });
});
