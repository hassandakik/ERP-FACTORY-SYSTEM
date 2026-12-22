/**
 * The Factory Proformas pricing and import actions
 * (client/src/pages/factory/factoryproformas/useFactoryProformasPricingImport.ts):
 * what each one posts and what the user is told for every server answer,
 * including actions the list screen does not show a button for.
 */
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { useFactoryProformasPricingImport } from "@/pages/factory/factoryproformas/useFactoryProformasPricingImport";

type Params = Parameters<typeof useFactoryProformasPricingImport>[0];
type Hook = ReturnType<typeof useFactoryProformasPricingImport>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function handledGlobally(message: string): Error {
  return Object.assign(new Error(message), { _handledGlobally: true });
}

function renderPricing(answer: () => Promise<Response>, overrides: Partial<Params> = {}) {
  const modeApiRequest = vi.fn(answer);
  const toast = vi.fn();
  const params = {
    customerId: 5,
    excelImportName: "",
    invalidateCustomerProformas: vi.fn(async () => undefined),
    modeApiRequest,
    setExcelImportDestination: vi.fn(),
    setExcelImportErrors: vi.fn(),
    setExcelImportLines: vi.fn(),
    setExcelImportLoading: vi.fn(),
    setExcelImportName: vi.fn(),
    setIsExcelImportOpen: vi.fn(),
    toast,
    ...overrides,
  } as Params;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useFactoryProformasPricingImport(params), { wrapper });
  const run = async (pick: (hook: Hook) => Promise<unknown>) => {
    await act(async () => {
      await pick(result.current).catch(() => undefined);
    });
  };
  return { run, modeApiRequest, toast, params };
}

describe("Factory proforma production repricing", () => {
  it("posts to the production-price route and counts lines without a production price", async () => {
    const { run, modeApiRequest, toast, params } = renderPricing(async () => jsonResponse({ updated: 3, skipped: 2 }));
    await run((hook) => hook.applyProductionPricesMutation.mutateAsync(11));

    expect(modeApiRequest).toHaveBeenCalledWith(
      "POST",
      "/api/factory/customer-proformas/11/apply-production-prices",
      {}
    );
    expect(params.invalidateCustomerProformas).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: "Production Prices Applied",
      description: "3 line(s) updated, 2 skipped (no production price)",
    });
  });

  it("says every line was updated when none were skipped", async () => {
    const { run, toast } = renderPricing(async () => jsonResponse({ updated: 4, skipped: 0 }));
    await run((hook) => hook.applyProductionPricesMutation.mutateAsync(11));

    expect(toast).toHaveBeenCalledWith({
      title: "Production Prices Applied",
      description: "4 line(s) updated with production prices",
    });
  });

  it("reports a failed production repricing, unless it was already reported", async () => {
    const failed = renderPricing(async () => Promise.reject(new Error("Proforma is locked")));
    await failed.run((hook) => hook.applyProductionPricesMutation.mutateAsync(11));
    expect(failed.toast).toHaveBeenCalledWith({
      title: "Update failed",
      description: "Proforma is locked",
      variant: "destructive",
    });

    const handled = renderPricing(async () => Promise.reject(handledGlobally("Offline")));
    await handled.run((hook) => hook.applyProductionPricesMutation.mutateAsync(11));
    expect(handled.toast).not.toHaveBeenCalled();
  });
});

describe("Factory proforma selling and agreed prices", () => {
  it("says every line got a selling price when none were skipped", async () => {
    const { run, toast } = renderPricing(async () => jsonResponse({ updated: 2, skipped: 0 }));
    await run((hook) => hook.applyCatalogPricesMutation.mutateAsync(12));

    expect(toast).toHaveBeenCalledWith({
      title: "Selling Prices Applied",
      description: "2 line(s) updated with selling prices",
    });
  });

  it("names a single saved agreed price in the singular", async () => {
    const { run, modeApiRequest, toast } = renderPricing(async () => jsonResponse({ saved: 1, destination: "MALI" }));
    await run((hook) => hook.saveAgreedPricesMutation.mutateAsync(12));

    expect(modeApiRequest).toHaveBeenCalledWith("POST", "/api/factory/customer-price-lists/5/from-proforma/12", {});
    expect(toast).toHaveBeenCalledWith({
      title: "Agreed prices saved",
      description: "1 price saved for destination MALI. Existing proformas were not changed.",
    });
  });

  it("refuses to save agreed prices without a customer and sends nothing", async () => {
    const { run, modeApiRequest, toast } = renderPricing(async () => jsonResponse({}), { customerId: null });
    await run((hook) => hook.saveAgreedPricesMutation.mutateAsync(12));

    expect(modeApiRequest).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: "Save failed",
      description: "No customer selected",
      variant: "destructive",
    });
  });

  it("stays quiet when a pricing failure was already reported globally", async () => {
    const { run, toast } = renderPricing(async () => Promise.reject(handledGlobally("Company changed")));
    await run((hook) => hook.saveAgreedPricesMutation.mutateAsync(12));
    await run((hook) => hook.applyAgreedPricesMutation.mutateAsync(12));
    await run((hook) => hook.applyCatalogPricesMutation.mutateAsync(12));

    expect(toast).not.toHaveBeenCalled();
  });
});

describe("Factory proforma bulk import", () => {
  const IMPORT = { customerId: 5, name: "Summer", destination: "MALI", isActive: false, lines: [] };

  it("shows the server's reason when the import is refused", async () => {
    const { run, modeApiRequest, toast, params } = renderPricing(async () =>
      jsonResponse({ message: "Unknown article K-1" }, 400)
    );
    await run((hook) => hook.bulkImportMutation.mutateAsync(IMPORT));

    expect(modeApiRequest).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/bulk", IMPORT);
    expect(toast).toHaveBeenCalledWith({
      title: "Import failed",
      description: "Unknown article K-1",
      variant: "destructive",
    });
    expect(params.setIsExcelImportOpen).not.toHaveBeenCalled();
  });

  it("keeps quiet about an import failure that was already reported", async () => {
    const { run, toast } = renderPricing(async () => Promise.reject(handledGlobally("Offline")));
    await run((hook) => hook.bulkImportMutation.mutateAsync(IMPORT));

    expect(toast).not.toHaveBeenCalled();
  });
});
