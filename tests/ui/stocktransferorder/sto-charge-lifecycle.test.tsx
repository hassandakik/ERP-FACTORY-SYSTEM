import { screen, waitFor, within } from "@testing-library/react";
import { EDIT_VOUCHER_ID, EXISTING_TRANSFER, TRANSFER_ID, YARD } from "./stoFixtures";
import { openOrder, processOrder, waitForOrderRows } from "./stoPage";

const path = "/api/stock-transfer-orders";
const charge = {
  description: "Transport",
  amount: "7.00",
  amountUsd: "7.00",
  currency: "USD",
  fxRateToUsd: "1",
  debitAccountId: 101,
  creditAccountId: 102,
};

async function openChargedOrder(status: "draft" | "posted" | "reversed") {
  const page = openOrder({
    edit: true,
    sources: [YARD.id],
    api(api) {
      api.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, {
        optional: status === "draft",
        voucherDate: "2026-11-15",
        description: "Charged order",
      });
      api.get("/api/stock-transfers", [
        {
          ...EXISTING_TRANSFER,
          chargeRevision: 2,
          chargeLifecycleStatus: status,
          charges: status === "reversed" ? [] : [charge],
        },
      ]);
      api.post(path, { status: "reversed", transfer: { chargeLifecycleStatus: "posted" } });
    },
  });
  await waitForOrderRows(2);
  return page;
}

async function showCharges(page: Awaited<ReturnType<typeof openChargedOrder>>) {
  const toggle = await screen.findByRole("button", { name: /additional charges/i });
  if (toggle.getAttribute("aria-expanded") !== "true") await page.user.click(toggle);
}

it("sends one versioned cancellation only after confirming, without a voucher write", async () => {
  const page = await openChargedOrder("posted");
  await showCharges(page);
  const reverse = screen.getByRole("button", { name: "Cancel posting" });
  await page.user.click(reverse);
  const prompt = within(await screen.findByRole("alertdialog", { name: "Cancel this transfer posting?" }));
  expect(prompt.getByText(/previous payment vouchers stay unchanged/i)).toBeVisible();
  await page.user.click(prompt.getByRole("button", { name: /^cancel$/i }));
  expect(page.sent("POST", path)).toHaveLength(0);

  await page.user.click(reverse);
  await page.user.click(await screen.findByRole("button", { name: "Cancel posting and save" }));
  await waitFor(() =>
    expect(page.sent("POST", path)).toEqual([
      {
        chargeLifecycle: {
          action: "reverse",
          transferId: TRANSFER_ID,
          expectedRevision: 2,
          requestId: expect.any(String),
        },
      },
    ])
  );
  expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)).toHaveLength(0);
  expect(page.sent("POST", `/api/vouchers/${EDIT_VOUCHER_ID}/finalize`)).toHaveLength(0);
});

it("allows new charges on a returned order and defaults to Optional", async () => {
  const page = await openChargedOrder("reversed");
  await showCharges(page);
  expect(screen.queryByRole("button", { name: "Cancel posting" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add Charge" })).toBeEnabled();
  expect(screen.getByTestId("switch-optional")).toHaveAttribute("aria-checked", "true");
  await processOrder(page);
  const dialog = within(await screen.findByRole("alertdialog", { name: "Reopen as Optional?" }));
  expect(page.sent("POST", path)).toHaveLength(0);
  await page.user.click(dialog.getByRole("button", { name: "Reopen as Optional" }));
  await waitFor(() =>
    expect(page.sent("POST", path)).toMatchObject([
      {
        chargeLifecycle: {
          action: "reopen",
          expectedRevision: 2,
          transferId: TRANSFER_ID,
        },
      },
    ])
  );
});

it("saves an existing charged draft through the revisioned lifecycle route only", async () => {
  const page = await openChargedOrder("draft");
  await processOrder(page);
  await waitFor(() =>
    expect(page.sent("POST", path)).toEqual([
      {
        chargeLifecycle: {
          action: "save-draft",
          transferId: TRANSFER_ID,
          expectedRevision: 2,
          requestId: expect.any(String),
          charges: [expect.objectContaining({ description: "Transport", amount: "7.00" })],
        },
      },
    ])
  );
  expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)).toHaveLength(0);
});

it("enables both ways to add the first charge on a loaded transfer order", async () => {
  const page = openOrder({
    edit: true,
    sources: [YARD.id],
    api(api) {
      api.get("/api/stock-transfers", [
        { ...EXISTING_TRANSFER, workflowOrigin: "stock_transfer_order", inventoryApplied: true },
      ]);
    },
  });
  await waitForOrderRows(2);
  await showCharges(page);
  expect(screen.getByRole("button", { name: "Add Charge" })).toBeEnabled();
  await page.user.click(screen.getByRole("button", { name: "Transportation" }));
  expect(screen.getByRole("button", { name: /Additional Charges \(1\)/i })).toBeInTheDocument();
  expect(page.sent("POST", path)).toHaveLength(0);
});

it("allows item revisions and sharing when draft charges match the saved order", async () => {
  const page = await openChargedOrder("draft");
  await waitFor(() => expect(screen.getByTestId("button-save-as-revision")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-export-order"));
  expect(await screen.findByTestId("send-export-no-cost-whatsapp")).not.toHaveAttribute("data-disabled");
  expect(screen.getByTestId("export-order-with-cost")).not.toHaveAttribute("data-disabled");
  expect(page.sent("POST", path)).toHaveLength(0);
});

it("confirms a posted order's return to Optional and sends its charges once", async () => {
  const page = await openChargedOrder("posted");
  await page.user.click(screen.getByTestId("switch-optional"));
  await processOrder(page);
  const dialog = within(await screen.findByRole("alertdialog", { name: "Make this transfer Optional?" }));
  expect(page.sent("POST", path)).toHaveLength(0);
  await page.user.click(dialog.getByRole("button", { name: "Make Optional" }));
  await waitFor(() =>
    expect(page.sent("POST", path)).toEqual([
      {
        chargeLifecycle: {
          transferId: TRANSFER_ID,
          expectedRevision: 2,
          action: "make-optional",
          requestId: expect.any(String),
          charges: [expect.objectContaining({ description: "Transport", creditAccountId: 102 })],
        },
      },
    ])
  );
});

it("accepts Transportation on a reversed order with zero charges", async () => {
  const page = await openChargedOrder("reversed");
  await showCharges(page);
  await page.user.click(screen.getByRole("button", { name: "Transportation" }));
  expect(screen.getByLabelText("Charge 1 description")).toHaveValue("Transportation");
  expect(screen.getByTestId("button-process-order")).toBeEnabled();
});
