/**
 * POS transfer orders list (PosTransferOrders.tsx): today's orders for the
 * cashier's locations, the applied/pending counts, filters, and the
 * destination approval queue.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { DEPOT, KIOSK, MARKET, openTransferOrders, PENDING, transferSummary } from "./posTransferFixtures";

import { emulateViewport } from "../viewport";

/** Phone (390px) or desktop (1280px) viewport for useErpPhoneLayout. */
function setPhoneViewport(phone: boolean) {
  emulateViewport(phone ? 390 : 1280);
}

async function keepOnly(
  page: ReturnType<typeof openTransferOrders>,
  testId: string,
  dialogName: string,
  value: string
) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialogName });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("POS transfer orders list", () => {
  it("shows a loading state until the orders arrive", async () => {
    let release: (value: unknown) => void = () => undefined;
    openTransferOrders({
      api: (api) =>
        api.get(
          "/api/stock-transfers/list",
          () => new Promise<object>((resolve) => (release = resolve as (value: unknown) => void))
        ),
    });
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.getByTestId("pos-orders-total")).toHaveTextContent("—");
    release([PENDING]);
    expect(await screen.findByTestId("row-transfer-501")).toBeInTheDocument();
  });

  it("lists today's orders and counts applied and pending ones", async () => {
    const page = openTransferOrders();
    expect(await screen.findByTestId("row-transfer-501")).toHaveTextContent("ST-501");
    expect(screen.getByTestId("badge-pending-501")).toBeInTheDocument();
    expect(screen.getByTestId("badge-applied-502")).toBeInTheDocument();
    expect(screen.getByTestId("pos-orders-total")).toHaveTextContent("2");
    expect(screen.getByTestId("pos-orders-applied")).toHaveTextContent("1");
    expect(screen.getByTestId("pos-orders-pending")).toHaveTextContent("1");
    expect(screen.getByText("2 orders")).toBeInTheDocument();
    // Applied orders can only be viewed, not adjusted.
    expect(screen.getByTestId("button-edit-501")).toBeInTheDocument();
    expect(screen.queryByTestId("button-edit-502")).toBeNull();
    const [read] = page.api.callsTo("GET", "/api/stock-transfers/list");
    expect(read.query.get("startDate")).toBe(read.query.get("endDate"));
  });

  it("hides orders that touch none of the cashier's locations", async () => {
    openTransferOrders({
      api: (api) =>
        api.get("/api/stock-transfers/list", [
          PENDING,
          transferSummary({
            voucherId: 503,
            voucherNumber: "ST-503",
            sourceLocationId: MARKET.id,
            destinationLocationId: 99,
          }),
        ]),
    });
    expect(await screen.findByTestId("row-transfer-501")).toBeInTheDocument();
    expect(screen.queryByTestId("row-transfer-503")).toBeNull();
    expect(screen.getByTestId("pos-orders-total")).toHaveTextContent("1");
  });

  it("shows an empty state when there are no orders", async () => {
    openTransferOrders({ api: (api) => api.get("/api/stock-transfers/list", []) });
    expect(await screen.findByText("No transfer orders found")).toBeInTheDocument();
    expect(screen.getByText("0 orders")).toBeInTheDocument();
  });

  it("shows an error with a retry when the orders cannot load", async () => {
    const page = openTransferOrders({
      api: (api) => api.get("/api/stock-transfers/list", respond(500, { message: "down" })),
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    expect(screen.queryByText("No transfer orders found")).toBeNull();
    page.api.get("/api/stock-transfers/list", [PENDING]);
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-transfer-501")).toBeInTheDocument();
  });

  it("filters by status and search, and clears the filters", async () => {
    const page = openTransferOrders();
    await screen.findByTestId("row-transfer-501");
    const clear = screen.getByTestId("button-clear-filters");
    expect(clear).toBeDisabled();

    await page.user.click(screen.getByRole("combobox", { name: "Status" }));
    await page.user.click(await screen.findByRole("option", { name: "Applied" }));
    expect(screen.queryByTestId("row-transfer-501")).toBeNull();
    expect(screen.getByTestId("row-transfer-502")).toBeInTheDocument();
    expect(screen.getByText("1 order")).toBeInTheDocument();

    await page.user.click(clear);
    expect(screen.getByTestId("row-transfer-501")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-list-search"), "cooking");
    expect(screen.queryByTestId("row-transfer-501")).toBeNull();
    expect(screen.getByTestId("row-transfer-502")).toBeInTheDocument();
  });

  it.each([false, true])(
    "filters the complete authorized order list while preserving toolbar summary cards (phone=%s)",
    async (phone) => {
      setPhoneViewport(phone);
      const page = openTransferOrders();
      await screen.findByTestId("row-transfer-501");
      const surface = phone ? "mobile" : "desktop";
      const other = phone ? "desktop" : "mobile";
      expect(screen.queryByTestId(`pos-transfer-orders-${other}-voucher`)).toBeNull();
      await keepOnly(page, `pos-transfer-orders-${surface}-voucher`, "Voucher column filter", "ST-502");
      expect(screen.queryByTestId("row-transfer-501")).toBeNull();
      expect(screen.getByTestId("row-transfer-502")).toBeInTheDocument();
      expect(screen.getByTestId("pos-orders-total")).toHaveTextContent("2");
      expect(screen.getByTestId("pos-orders-applied")).toHaveTextContent("1");
      expect(screen.getByTestId("pos-orders-pending")).toHaveTextContent("1");
      expect(screen.getByText("1 order")).toBeInTheDocument();
    }
  );

  it("offers New Transfer only to cashiers with more than one location", async () => {
    openTransferOrders({ api: (api) => api.get("/api/my-locations", [DEPOT]) });
    await screen.findByTestId("row-transfer-501");
    expect(screen.queryByTestId("button-new-transfer")).toBeNull();
  });

  it("does not show the approval queue to users it is not enabled for", async () => {
    const page = openTransferOrders();
    await screen.findByTestId("row-transfer-501");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/pos-transfer-approval/queue")).toHaveLength(1));
    expect(screen.queryByTestId("pos-transfer-approval-queue")).toBeNull();
  });
});

describe("POS transfer approval queue", () => {
  const queue = {
    enabled: true,
    destinations: [
      {
        destinationId: KIOSK.id,
        destinationName: KIOSK.name,
        transferCount: 2,
        pendingRevisionCount: 1,
        transfers: [
          { transferId: 51, voucherNumber: "ST-501", pendingRevisionCount: 1 },
          { transferId: 54, voucherNumber: "ST-504", pendingRevisionCount: 0 },
        ],
      },
    ],
  };

  it("approves only the vouchers left ticked and reports the result", async () => {
    const page = openTransferOrders({
      api: (api) => {
        api.get("/api/pos-transfer-approval/queue", queue);
        api.post("/api/pos-transfer-approval/destination/:id/approve-send", {
          approved: 1,
          total: 1,
          sent: true,
          failures: [],
          message: "1 transfer approved and sent to Beach Kiosk.",
        });
      },
    });
    const card = await screen.findByTestId("pos-transfer-approval-queue");
    expect(within(card).getByText("1 destinations · 2 transfers")).toBeInTheDocument();
    expect(within(card).getByText("2 transfers · 1 pending revision")).toBeInTheDocument();
    await page.user.click(within(card).getByRole("checkbox", { name: "Include ST-504" }));
    await page.user.click(within(card).getByRole("button", { name: /Approve All & Send/ }));

    await waitFor(() =>
      expect(page.sent("POST", "/api/pos-transfer-approval/destination/4/approve-send")).toHaveLength(1)
    );
    expect(page.sent("POST", "/api/pos-transfer-approval/destination/4/approve-send")[0]).toEqual({
      transferIds: [51],
    });
    expect(await screen.findByText("Approved and sent")).toBeInTheDocument();
  });

  it("will not approve a destination with every voucher unticked", async () => {
    const page = openTransferOrders({ api: (api) => api.get("/api/pos-transfer-approval/queue", queue) });
    const card = await screen.findByTestId("pos-transfer-approval-queue");
    await page.user.click(within(card).getByRole("checkbox", { name: "Include ST-501" }));
    await page.user.click(within(card).getByRole("checkbox", { name: "Include ST-504" }));
    expect(within(card).getByRole("button", { name: /Approve All & Send/ })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("explains a refused approval", async () => {
    const page = openTransferOrders({
      api: (api) => {
        api.get("/api/pos-transfer-approval/queue", queue);
        api.post(
          "/api/pos-transfer-approval/destination/:id/approve-send",
          respond(409, { message: "No WhatsApp group" })
        );
      },
    });
    const card = await screen.findByTestId("pos-transfer-approval-queue");
    await page.user.click(within(card).getByRole("button", { name: /Approve All & Send/ }));
    expect(await screen.findByText("Could not approve")).toBeInTheDocument();
    expect(screen.getByText("No WhatsApp group")).toBeInTheDocument();
  });

  it("says when nothing is waiting for approval", async () => {
    openTransferOrders({
      api: (api) => api.get("/api/pos-transfer-approval/queue", { enabled: true, destinations: [] }),
    });
    expect(await screen.findByText("No pending transfer orders to approve.")).toBeInTheDocument();
  });
});
