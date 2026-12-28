/**
 * The Factory shipping-container rows are cached per company: after a company
 * switch the board never shows the previous company's rows while the new
 * company's load. Adding or removing a row's document refreshes the
 * company-scoped row lists (they show each row's document count).
 */
import React from "react";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const company = vi.hoisted(() => ({ current: { id: 7, role: "Admin" } as { id: number; role: string } }));
vi.mock("@/contexts/CompanyContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
  useOptionalCompany: () => ({ selectedCompany: company.current }),
  useCompany: () => ({ selectedCompany: company.current }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { queryClient } from "@/lib/queryClient";
import { ConfirmHost } from "@/components/ConfirmHost";
import { useFactoryShippingContainersData } from "@/pages/factory/dailyproductionreport/useFactoryShippingContainersData";
import { DocumentsModal } from "@/pages/factory/factoryshippingcontainers/components/DocumentsModal";
import { LIST_KEY } from "@/pages/factory/factoryshippingcontainers/utils";

const rowsByCompany: Record<number, Array<{ id: number; invoiceNumber: string }>> = {
  7: [{ id: 1, invoiceNumber: "INV-A" }],
  8: [{ id: 2, invoiceNumber: "INV-B" }],
};
let releaseCompanyB: () => void = () => undefined;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  queryClient.clear();
  company.current = { id: 7, role: "Admin" };
  const companyBGate = new Promise<void>((resolve) => {
    releaseCompanyB = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/auth/me")) return json({ id: 1, currentCompanyId: company.current.id });
      if (url.endsWith("/sync")) return json({ created: 0 });
      if (url.startsWith(`${LIST_KEY}?isDone=false`)) {
        const companyId = company.current.id;
        if (companyId === 8) await companyBGate;
        return json(rowsByCompany[companyId]);
      }
      if (url === `${LIST_KEY}/3/documents` && (!init?.method || init.method === "GET")) {
        return json([
          {
            id: 5,
            scrId: 3,
            displayName: "Bill of lading",
            fileName: "bl.pdf",
            originalName: "bl.pdf",
            fileUrl: "/files/bl.pdf",
            fileType: "application/pdf",
            fileSize: 10,
            uploadedBy: null,
            uploadedAt: "2026-11-30T10:00:00.000Z",
          },
        ]);
      }
      if (url === `${LIST_KEY}/3/documents/5` && init?.method === "DELETE") return json({ success: true });
      return json({}, 404);
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  queryClient.clear();
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

describe("shipping-container rows per company", () => {
  it("never shows the previous company's rows after a switch", async () => {
    const { result, rerender } = renderHook(
      () =>
        useFactoryShippingContainersData({
          donePage: 1,
          setDonePage: vi.fn(),
          doneExpanded: false,
          docsRowId: null,
          toast: vi.fn(),
          setShippingInvoiceUploadingId: vi.fn(),
          shippingInvoiceUploadingId: null,
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.activeRows.map((row) => row.id)).toEqual([1]));

    company.current = { id: 8, role: "Admin" };
    rerender();
    // Company B's rows are still loading: nothing from company A is shown meanwhile.
    expect(result.current.activeRows).toEqual([]);
    await act(async () => releaseCompanyB());
    await waitFor(() => expect(result.current.activeRows.map((row) => row.id)).toEqual([2]));

    const cachedCompanies = queryClient
      .getQueryCache()
      .findAll({ queryKey: [LIST_KEY] })
      .map((query) => query.queryKey[1]);
    expect([...new Set(cachedCompanies)].sort()).toEqual([7, 8]);
  });

  it("refreshes the company's row lists after a document is removed", async () => {
    const activeKey = [LIST_KEY, 7, "active"];
    queryClient.setQueryData(activeKey, rowsByCompany[7]);
    expect(queryClient.getQueryState(activeKey)?.isInvalidated).toBe(false);

    render(
      <>
        <DocumentsModal open rowId={3} invoiceNumber="INV-A" onClose={vi.fn()} />
        <ConfirmHost />
      </>,
      { wrapper }
    );
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("button-remove-doc-5"));
    // Removing a document asks first.
    await user.click(await screen.findByTestId("button-confirm-confirm"));
    await waitFor(() => expect(screen.queryByTestId("row-doc-5")).not.toBeInTheDocument());
    await waitFor(() => expect(queryClient.getQueryState(activeKey)?.isInvalidated).toBe(true));
  });
});
