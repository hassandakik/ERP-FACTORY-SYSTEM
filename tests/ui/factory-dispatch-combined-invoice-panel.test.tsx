/**
 * The final combined invoice preview shows the trucks' customer totals, the
 * dispatch charges already inside them as one net figure (billable fees less
 * discounts), the original order charges and the one final invoice total.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import FactoryDispatchCombinedInvoicePanel from "@/pages/factory/loading-dispatch-compare/FactoryDispatchCombinedInvoicePanel";

afterEach(cleanup);

describe("combined invoice preview", () => {
  it("shows the trip dispatch charges once, net of discounts, inside the posted trip totals", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(["/api/factory/customer-orders/7/loading-dispatches/combined-invoice/preview", 1], {
      finalized: false,
      ready: true,
      fingerprint: "f".repeat(64),
      tripCount: 2,
      physicalBales: 2,
      tripCustomerTotal: "82.20",
      tripBillableCharges: "35.25",
      tripDiscounts: "3.05",
      originalOrderCharges: "125.00",
      finalInvoiceTotal: "207.20",
    });
    render(
      <QueryClientProvider client={client}>
        <FactoryDispatchCombinedInvoicePanel
          orderId={7}
          companyId={1}
          signedFingerprint={"f".repeat(64)}
          isSupervisor
          onFinalized={vi.fn()}
        />
      </QueryClientProvider>
    );
    const net = defined(
      (await screen.findByText("Dispatch charges included above (all trips, net)")).parentElement,
      "...ove (all trips, net)')).parentElement"
    );
    expect(net).toHaveTextContent("$ 32.20");
    expect(screen.getByText("Already-posted trip customer totals").parentElement).toHaveTextContent("$ 82.20");
    expect(
      defined(screen.getByText("One final invoice").parentElement, "...xt('One final invoice').parentElement")
        .parentElement
    ).toHaveTextContent("$ 207.20");
  });
});
