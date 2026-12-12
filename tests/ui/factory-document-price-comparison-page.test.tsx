/**
 * The Factory document price comparison page, rendered: it compares a
 * proforma's or invoice's lines with current selling prices, shows the
 * summary cards and the line table with totals, filters rows, hides itself
 * when selling prices are hidden or access is restricted, refuses a document
 * from another company, and reports a timed-out request as such.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  access: {} as Record<string, unknown>,
  settings: { hideSellingPrice: false } as Record<string, unknown>,
  documentCompanyId: 7,
  catalogCompanyId: 7,
  denyReport: false,
  hangReport: false,
  requests: [] as string[],
}));
vi.mock("@/contexts/CompanyContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
  useOptionalCompany: () => ({ selectedCompany: { id: 7 } }),
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/factory/invoicing", vi.fn()],
}));

import FactoryDocumentPriceComparison, {
  FactoryDocumentCompareButton,
} from "@/pages/factory/document-price-comparison/FactoryDocumentPriceComparison";

const fullAccess = {
  companyId: 7,
  hasFactoryAccess: true,
  fullAccess: true,
  hideAllCosts: false,
  hiddenCostFields: [] as string[],
};

const proforma = () => ({
  id: 42,
  companyId: state.documentCompanyId,
  name: "PF-42",
  lines: [
    { articleCode: "HMD1", productName: "Shirts", quantity: 2, pricePerBale: "100" },
    { articleCode: "HMD2", productName: "Jeans", quantity: 3, pricePerBale: "50" },
    { articleCode: "GONE", productName: "Retired", quantity: 1, pricePerBale: "10" },
  ],
});
const catalog = () => [
  { companyId: state.catalogCompanyId, articleCode: "HMD1", sellingPrice: "120", categoryId: 1, active: true },
  { companyId: state.catalogCompanyId, articleCode: "HMD2", sellingPrice: "40", categoryId: 2, active: true },
];

function respond(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

beforeEach(() => {
  state.access = fullAccess;
  state.settings = { hideSellingPrice: false };
  state.documentCompanyId = 7;
  state.catalogCompanyId = 7;
  state.denyReport = false;
  state.hangReport = false;
  state.requests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      state.requests.push(url);
      if (url === "/api/factory/settings") return respond(state.settings);
      if (url === "/api/factory/categories")
        return respond([
          { id: 1, name: "Cream" },
          { id: 2, name: "Number 1" },
        ]);
      if (url.startsWith("/api/factory/bale-products")) return respond(catalog());
      if (url === "/api/factory/customer-proformas/42?profile=price-comparison&comparisonKind=proforma") {
        if (state.denyReport) return respond({ message: "Forbidden" }, 403);
        if (state.hangReport) {
          return new Promise<Response>((_, reject) =>
            init?.signal?.addEventListener("abort", () =>
              reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
            )
          );
        }
        return respond(proforma());
      }
      return respond({ message: "not found" }, 404);
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: async () => state.access } },
  });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe("Factory document price comparison page", () => {
  it("compares the proforma with current selling prices in cards, rows and totals", async () => {
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Price comparison — PF-42")).toBeInTheDocument();
    expect(screen.getByText("Proforma value versus current factory selling prices")).toBeInTheDocument();

    const details = screen.getByRole("region", { name: "Price comparison details" });
    const rows = within(details).getAllByRole("row");
    // Header, three lines, footer.
    expect(rows).toHaveLength(5);
    expect(rows[1]).toHaveTextContent("HMD1");
    expect(rows[1]).toHaveTextContent("$200.00");
    expect(rows[1]).toHaveTextContent("$240.00");
    expect(rows[1]).toHaveTextContent("$40.00");
    expect(within(details).getByText("Cream")).toBeInTheDocument();
    // The retired article has no current price, so totals cover matched lines only.
    expect(screen.getByText(/Incomplete comparison: 1 unresolved line/)).toBeInTheDocument();
    expect(rows[4]).toHaveTextContent("MATCHED TOTAL");
    expect(screen.getByText("Gain / shortfall (matched)")).toBeInTheDocument();
    expect(screen.getByText("3 items")).toBeInTheDocument();
  });

  it("is unavailable when selling prices are hidden or the user's access is restricted", async () => {
    state.settings = { hideSellingPrice: true };
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Price comparison unavailable")).toBeInTheDocument();
    expect(state.requests).not.toContain("/api/factory/customer-proformas/42?profile=price-comparison&comparisonKind=proforma");
    cleanup();

    state.settings = { hideSellingPrice: false };
    state.requests = [];
    state.access = { ...fullAccess, hiddenCostFields: ["hide_proforma_price"] };
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Price comparison unavailable")).toBeInTheDocument();
    expect(state.requests).toEqual([]);
  });

  it("refuses a document that belongs to another company", async () => {
    state.documentCompanyId = 8;
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Unable to load comparison")).toBeInTheDocument();
    expect(screen.getByText("Comparison data does not match the selected company or document.")).toBeInTheDocument();
  });

  it("refuses an out-of-company price catalog", async () => {
    state.catalogCompanyId = 8;
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Unable to load comparison")).toBeInTheDocument();
    expect(screen.getByText("Comparison data does not match the selected company or document.")).toBeInTheDocument();
  });

  it("does not render a comparison or its export after the server refuses pricing", async () => {
    state.denyReport = true;
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    expect(await screen.findByText("Unable to load comparison")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Price comparison details" })).not.toBeInTheDocument();
  });

  it("reports a request that runs past its time limit as timed out", async () => {
    state.hangReport = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mount(<FactoryDocumentPriceComparison kind="proforma" id={42} />);
    await waitFor(() => expect(state.requests).toContain("/api/factory/customer-proformas/42?profile=price-comparison&comparisonKind=proforma"));
    await vi.advanceTimersByTimeAsync(26_000);
    expect(await screen.findByText("Comparison request timed out. Refresh prices to retry.")).toBeInTheDocument();
  });

  it("offers the compare button only to users who may see the prices", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    mount(<FactoryDocumentCompareButton kind="invoice" id={9} />);
    fireEvent.click(await screen.findByTestId("button-compare-invoice-9"));
    expect(open).toHaveBeenCalledWith(
      "/factory/invoicing?tab=invoices&compareKind=invoice&compareId=9",
      "_blank",
      "noopener,noreferrer"
    );
    cleanup();

    state.access = { ...fullAccess, hideAllCosts: true };
    mount(<FactoryDocumentCompareButton kind="invoice" id={9} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId("button-compare-invoice-9")).not.toBeInTheDocument();
  });
});
