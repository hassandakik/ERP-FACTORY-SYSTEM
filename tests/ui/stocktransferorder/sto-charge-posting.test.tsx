import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { SHOP, YARD, orderItem } from "./stoFixtures";
import { openOrder, processOrder, waitForOrderRows } from "./stoPage";

const charge = {
  id: "test-charge",
  description: "Loading",
  amount: "4.00",
  currency: "USD",
  fxRateToUsd: "1",
  debitAccountId: "101",
  creditAccountId: "102",
};

it("restores charges, sends them with the order and keeps the same request ID after a failure", async () => {
  const page = openOrder({
    sources: [YARD.id],
    draft: { destinationLocationId: SHOP.id, orderItems: [orderItem()], charges: [charge] },
    api: (api) => api.post("/api/stock-transfer-orders", respond(409, { message: "Retry test" })),
  });
  await page.user.click(await screen.findByTestId("button-restore-draft"));
  await waitForOrderRows(1);
  await processOrder(page);
  await waitFor(() => expect(page.sent("POST", "/api/stock-transfer-orders")).toHaveLength(1));
  const request = page.sent("POST", "/api/stock-transfer-orders")[0];
  expect(request).toMatchObject({
    clientRequestId: expect.any(String),
    charges: [
      {
        description: "Loading",
        amount: "4.00",
        currency: "USD",
        fxRateToUsd: "1",
        debitAccountId: 101,
        creditAccountId: 102,
      },
    ],
  });
  await waitFor(() => expect(screen.getByTestId("button-process-order")).toBeEnabled());
  await processOrder(page);
  await waitFor(() => expect(page.sent("POST", "/api/stock-transfer-orders")).toHaveLength(2));
  expect(page.sent("POST", "/api/stock-transfer-orders")[1]).toEqual(request);
});

it("saves optional charged orders with charges intact and no implicit finalization", async () => {
  const page = openOrder({
    sources: [YARD.id],
    draft: { destinationLocationId: SHOP.id, orderItems: [orderItem()], charges: [charge], isOptional: true },
    api: (api) => api.post("/api/stock-transfer-orders", { transfer: { chargeLifecycleStatus: "draft" } }),
  });
  await page.user.click(await screen.findByTestId("button-restore-draft"));
  await waitForOrderRows(1);
  await processOrder(page);
  await waitFor(() => expect(page.sent("POST", "/api/stock-transfer-orders")).toHaveLength(1));
  expect(page.sent("POST", "/api/stock-transfer-orders")[0]).toMatchObject({
    optional: true,
    charges: [{ description: "Loading", amount: "4.00" }],
  });
  expect(await screen.findByText(/without moving stock or posting accounts/)).toBeInTheDocument();
});
