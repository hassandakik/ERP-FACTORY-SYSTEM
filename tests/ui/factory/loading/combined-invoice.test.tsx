/** The one customer invoice for all trucks: its review, refusal, confirmation and finished state. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import FactoryDispatchCombinedInvoicePanel from "@/pages/factory/loading-dispatch-compare/FactoryDispatchCombinedInvoicePanel";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const BASE = "/api/factory/customer-orders/42/loading-dispatches/combined-invoice";
const SIGNED = "f".repeat(64);
const preview = (over: object = {}) => ({
  finalized: false,
  ready: true,
  blockingReasons: [],
  fingerprint: SIGNED,
  invoiceNumber: null,
  tripCount: 2,
  physicalBales: 3,
  tripCustomerTotal: "82.20",
  finalInvoiceTotal: "207.20",
  originalCharges: [
    { id: 1, name: "Clearing", amount: "100", alreadyPosted: true },
    { id: 2, name: "Packing", amount: "25", alreadyPosted: false },
  ],
  ...over,
});
const onFinalized = vi.fn();
const open = (options: RenderPageOptions & { supervisor?: boolean } = {}) => {
  const { supervisor = true, api, ...rest } = options;
  return renderPage(
    <FactoryDispatchCombinedInvoicePanel
      orderId={42}
      companyId={1}
      signedFingerprint={SIGNED}
      isSupervisor={supervisor}
      onFinalized={onFinalized}
    />,
    {
      appMode: "factory",
      ...rest,
      api: (fake) => {
        fake.get(`${BASE}/preview`, preview());
        api?.(fake);
      },
    }
  );
};

describe("Combined dispatch invoice", () => {
  it("is finalized only from the confirmation, against the signed evidence", async () => {
    let answer: object = respond(409, { message: "Evidence changed" });
    const page = open({ api: (api) => api.post(`${BASE}/finalize`, () => answer) });
    const start = await screen.findByTestId("button-finalize-combined-factory-invoice");
    expect(screen.getByText("Clearing (already posted)")).toBeInTheDocument();
    await page.user.click(start);
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
    await page.user.click(start);
    await page.user.click(await screen.findByTestId("button-confirm-combined-invoice"));
    expect(await screen.findByText("Combined invoice not finalized")).toBeInTheDocument();
    expect(onFinalized).not.toHaveBeenCalled();
    answer = { invoiceNumber: "INV-9", message: "Saved" };
    await waitFor(() => expect(screen.getByTestId("button-confirm-combined-invoice")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-confirm-combined-invoice"));
    expect(await screen.findByText("One combined invoice finalized — INV-9")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/finalize`).at(-1)).toMatchObject({ expectedFingerprint: SIGNED, confirm: true });
    expect(onFinalized).toHaveBeenCalledTimes(1);
  });

  it("explains why it cannot be finalized yet", async () => {
    open({
      api: (api) =>
        api.get(
          `${BASE}/preview`,
          preview({ ready: false, blockingReasons: ["Truck 2 is open"], tripCount: undefined, originalCharges: [] })
        ),
    });
    expect(await screen.findByText("• Truck 2 is open")).toBeInTheDocument();
    expect(screen.getByTestId("button-finalize-combined-factory-invoice")).toBeDisabled();
  });

  it("shows the finished invoice and warns when the record no longer matches", async () => {
    open({
      supervisor: false,
      api: (api) =>
        api.get(
          `${BASE}/preview`,
          preview({
            finalized: true,
            invoiceNumber: "INV-9",
            orderConsistent: false,
            finalization: { finalInvoiceTotal: "207.20", tripCount: 2, shippedBales: 3 },
          })
        ),
    });
    expect(await screen.findByText("Invoice INV-9 finalized")).toBeInTheDocument();
    expect(screen.getByText("2 trips · 3 shipped bales")).toBeInTheDocument();
    expect(screen.getByText(/does not match the consolidated posting/)).toBeInTheDocument();
  });

  it("says why the totals could not be loaded", async () => {
    open({ api: (api) => api.get(`${BASE}/preview`, respond(500, { message: "Totals offline" })) });
    expect(await screen.findByText("Totals offline", undefined, { timeout: 5000 })).toBeInTheDocument();
  });
});
