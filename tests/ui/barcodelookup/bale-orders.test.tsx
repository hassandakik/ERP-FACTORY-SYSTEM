/** A bale that sits in a customer order: returning it to stock and swapping it for another one. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fill } from "../pageControls";
import type { FakeHandler } from "../fakeApi";
import { respond } from "../pageHarness";
import { LOOKUP, REF, bale, lookup, openBale } from "./baleLookupPage";

const INFO = "/api/factory/bales/71/order-info";
const RETURN = "/api/factory/bales/71/return-to-stock";
const SWAP = "/api/factory/bales/swap";
const OTHER = "/api/lookup/reference/REF200012";
const order = (over: Record<string, unknown> = {}) => ({
  id: 5,
  status: "RESERVED",
  invoiceNumber: "INV-5",
  grandTotal: "1200.50",
  customerName: "Blue Market",
  totalBalesInOrder: 12,
  ...over,
});
const sold = lookup({ baleInfo: bale({ status: "SOLD" }) });

async function openReturn(info: FakeHandler, api?: Parameters<typeof openBale>[1]) {
  const page = await openBale(sold, {
    ...api,
    api: (fake) => {
      fake.get(INFO, info);
      api?.api?.(fake);
    },
  });
  await page.user.click(screen.getByTestId("button-return-to-stock"));
  return page;
}

describe("return to stock", () => {
  it("takes the bale out of its order and says what the invoice became", async () => {
    const page = await openReturn(order(), {
      api: (api) => api.post(RETURN, { invoiceNumber: "INV-5", newGrandTotal: "1100" }),
    });
    expect(await screen.findByText("Blue Market")).toBeInTheDocument();
    expect(screen.getByText(/Order totals will be recalculated/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-return-to-stock"));
    expect(await screen.findByText(/Invoice INV-5 updated to \$1,100.00/)).toBeInTheDocument();
    expect(page.sent("POST", RETURN)).toHaveLength(1);
    await waitFor(() => expect(page.api.callsTo("GET", LOOKUP)).toHaveLength(2));
  });

  it("warns that a finalized invoice changes, and shows a refusal", async () => {
    const page = await openReturn(order({ status: "FINALIZED" }), {
      api: (api) => api.post(RETURN, respond(409, { message: "Period is closed" })),
    });
    expect(await screen.findByText(/update the customer's balance/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-return-to-stock"));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    expect(screen.getByTestId("dialog-return-to-stock")).toBeInTheDocument();
  });

  it("does not take the last bale out of an order", async () => {
    const page = await openReturn(order({ totalBalesInOrder: 1 }));
    expect(await screen.findByText(/This is the last bale in the order/)).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-return-to-stock")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-cancel-return-to-stock"));
    expect(page.writes()).toEqual([]);
  });

  it("returns a bale that has no order, as it says", async () => {
    const page = await openReturn(respond(200, null), { api: (api) => api.post(RETURN, { orderId: null }) });
    expect(await screen.findByText(/it will simply be returned to stock/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-return-to-stock"));
    expect(await screen.findByText("Bale returned to stock")).toBeInTheDocument();
    expect(page.sent("POST", RETURN)).toHaveLength(1);
  });

  it("does not claim there is no order when the order could not be read", async () => {
    await openReturn(respond(400, { message: "No company selected" }));
    expect(await screen.findByText("Failed to load order details", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.queryByText(/simply be returned/)).toBeNull();
    expect(screen.getByTestId("button-confirm-return-to-stock")).toBeDisabled();
  });

  it("releases a bale from an open loading, even the last one", async () => {
    const release = "/api/factory/bales/71/release-from-loading";
    const page = await openBale(
      lookup({
        loadedOnOrder: { orderId: 5, status: "LOADING", orderDate: "2026-08-12", totalQtyBales: 1, baleWeight: "45" },
      }),
      {
        api: (api) => {
          api.get(INFO, order({ status: "LOADING", totalBalesInOrder: 1 }));
          api.post(release, {});
        },
      }
    );
    expect(screen.queryByTestId("button-move-stock-bale")).toBeNull();
    await page.user.click(screen.getByTestId("button-return-to-stock"));
    expect(await screen.findByTestId("return-open-loading-info")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-return-to-stock"));
    await waitFor(() => expect(page.sent("POST", release)).toHaveLength(1));
    expect(page.sent("POST", RETURN)).toEqual([]);
  });
});

describe("swapping a bale", () => {
  const replacement = (status: string) => ({
    ...lookup({ baleInfo: bale({ id: 72, referenceNumber: "REF200012", status }) }),
    labelPrint: { referenceNumber: "REF200012", articleCode: "SH-1", approxWeightKg: "44" },
  });

  it("looks the replacement up, then swaps the two references", async () => {
    const page = await openBale(sold, {
      api: (api) => {
        api.get(OTHER, replacement("IN_STOCK"));
        api.post(SWAP, { replacedRef: REF, replacementRef: "REF200012", invoiceNumber: "INV-5", newGrandTotal: "900" });
      },
    });
    await page.user.click(screen.getByTestId("button-swap-bale"));
    expect(screen.getByTestId("button-confirm-swap")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-swap-ref"), "REF200012{Enter}");
    expect(await screen.findByText("Replacement Bale")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-swap"));
    expect(await screen.findByText(/REF200001 → REF200012 in the order. Invoice INV-5/)).toBeInTheDocument();
    expect(page.sent("POST", SWAP)).toEqual([{ currentBaleRef: REF, replacementBaleRef: "REF200012" }]);
  });

  it("only accepts a bale in stock, and forgets the check when the reference changes", async () => {
    const page = await openBale(sold, { api: (api) => api.get(OTHER, replacement("SOLD")) });
    await page.user.click(screen.getByTestId("button-swap-bale"));
    fill("input-swap-ref", "REF200012");
    await page.user.click(screen.getByTestId("button-lookup-swap-ref"));
    expect(await screen.findByText(/This bale is not IN_STOCK/)).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-swap")).toBeDisabled();
    fill("input-swap-ref", "REF2");
    expect(screen.queryByText(/This bale is not IN_STOCK/)).toBeNull();
    page.api.get("/api/lookup/reference/REF2", respond(404, { message: "Reference not found" }));
    await page.user.click(screen.getByTestId("button-lookup-swap-ref"));
    expect(await screen.findByText("Reference not found")).toBeInTheDocument();
    page.api.get("/api/lookup/reference/REF2", lookup({ baleInfo: null }));
    await page.user.click(screen.getByTestId("button-lookup-swap-ref"));
    expect(await screen.findByText("Bale not found")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-swap"));
    expect(page.writes()).toEqual([]);
  });

  it("shows why a swap was refused", async () => {
    const page = await openBale(sold, {
      api: (api) => {
        api.get(OTHER, replacement("IN_STOCK"));
        api.post(SWAP, respond(409, { message: "Different product" }));
      },
    });
    await page.user.click(screen.getByTestId("button-swap-bale"));
    await page.user.type(screen.getByTestId("input-swap-ref"), "REF200012{Enter}");
    await screen.findByText("Replacement Bale");
    await page.user.click(screen.getByTestId("button-confirm-swap"));
    expect(await screen.findByText("Different product")).toBeInTheDocument();
  });
});
