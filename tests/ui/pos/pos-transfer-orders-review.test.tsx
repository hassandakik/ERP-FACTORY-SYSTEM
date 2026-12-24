/**
 * Approving transfers per destination when something goes wrong, and reading a
 * transfer's revision history whatever became of each revision.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { DEPOT, KIOSK, openTransferOrders, transferDetail } from "./posTransferFixtures";

const APPROVE = "/api/pos-transfer-approval/destination/4/approve-send";
const queue = {
  enabled: true,
  destinations: [
    {
      destinationId: KIOSK.id,
      destinationName: KIOSK.name,
      transferCount: 1,
      pendingRevisionCount: 2,
      transfers: [{ transferId: 51, voucherNumber: "ST-501", pendingRevisionCount: 2 }],
    },
  ],
};

function openQueue(answer: unknown) {
  return openTransferOrders({
    api: (api) => {
      api.get("/api/pos-transfer-approval/queue", queue);
      api.post("/api/pos-transfer-approval/destination/:id/approve-send", answer as object);
    },
  });
}

describe("POS transfer approval outcomes", () => {
  it("cannot approve once every transfer is left out, until one is put back", async () => {
    const page = openQueue({ approved: 1, total: 1, failures: [], sent: true, message: "1 transfer approved" });
    const include = await screen.findByRole("checkbox", { name: "Include ST-501" });
    expect(screen.getByText("1 transfer · 2 pending revisions")).toBeInTheDocument();
    await page.user.click(include);
    const approve = screen.getByTestId("approve-send-destination-4");
    expect(approve).toBeDisabled();
    await page.user.click(include);
    await page.user.click(approve);
    await waitFor(() => expect(page.sent("POST", APPROVE)).toEqual([{ transferIds: [51] }]));
    expect(await screen.findByText("Approved and sent")).toBeInTheDocument();
  });

  it("says when the transfers were approved but not sent", async () => {
    const page = openQueue({ approved: 1, total: 1, failures: [], sent: false, message: "WhatsApp group not linked" });
    await page.user.click(await screen.findByTestId("approve-send-destination-4"));
    expect(await screen.findByText("Approval needs attention")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp group not linked")).toBeInTheDocument();
  });
});

describe("POS transfer revision history", () => {
  const revision = (id: number, overrides: Record<string, unknown>) => ({
    id,
    revisionNumber: id,
    optional: false,
    createdAt: "2026-06-14T09:15:00Z",
    items: [
      {
        stockItemId: 11,
        stockItemName: "Rice 25kg",
        sourceLocationName: DEPOT.name,
        originalQuantity: "10",
        delta: "2",
        newQuantity: "12",
      },
    ],
    ...overrides,
  });

  it("names each revision's outcome, route and change", async () => {
    const page = openTransferOrders({
      api: (api) =>
        api.get("/api/pos-transfer-detail", {
          ...transferDetail(),
          revisions: [
            revision(1, { status: "cancelled" }),
            revision(2, {
              status: "superseded",
              sourceLocationName: "Old Depot",
              destinationLocationName: "Old Kiosk",
            }),
            // Saved before revisions had a status of their own.
            revision(3, { optional: true, items: [] }),
          ],
        }),
    });
    await page.user.click(await screen.findByTestId("button-view-501"));
    const dialog = await screen.findByRole("dialog", { name: /ST-501/ });
    expect(await within(dialog).findByText("Cancelled")).toBeInTheDocument();
    expect(within(dialog).getByText("Superseded")).toBeInTheDocument();
    expect(within(dialog).getByText("Pending Admin Review")).toBeInTheDocument();
    expect(within(dialog).getByText("Old Kiosk")).toBeInTheDocument();
    expect(within(dialog).getByText("Unknown")).toBeInTheDocument();
    expect(within(dialog).getAllByText("+2")).toHaveLength(2);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
