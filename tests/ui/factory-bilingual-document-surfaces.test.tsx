/**
 * Factory bilingual surfaces, exercised: the catalog translation editor
 * patches only the Arabic fields of an existing product or category, the
 * invoice detail page downloads English and Arabic invoices, loading lists and
 * no-charge PDFs, and the document actions also serve the loading-scan page.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  location: "/factory/invoices/42/loading-scan",
  downloadFromUrl: vi.fn(async (_url: string, _options?: unknown) => "file"),
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => [mocks.location, vi.fn()],
  useRoute: () => [true, { id: "42" }],
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));
vi.mock("@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetail", () => ({
  default: () => <div data-testid="invoice-detail" />,
}));
vi.mock("@/components/export/ReportExportMenu", () => ({
  ReportExportMenu: ({ options }: { options: Array<{ id: string; label: string; onSelect: () => void }> }) => (
    <div>
      {options.map((option) => (
        <button key={option.id} type="button" onClick={option.onSelect}>
          {option.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

import { FactoryCatalogTranslationEditor } from "@/components/FactoryCatalogTranslationEditor";
import { FactoryBilingualDocumentActions } from "@/components/FactoryBilingualDocumentActions";
import FactoryInvoiceDetailBilingual from "@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetailBilingual";

const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
  const body = url.startsWith("/api/factory/bale-products?")
    ? [{ id: 5, articleCode: "HMD10001", nameEn: "Shirts", nameAr: "قمصان", descriptionAr: null }]
    : url.startsWith("/api/factory/categories?")
      ? [{ id: 8, nameEn: "Cream Summer", nameAr: null }]
      : {};
  return {
    ok: true,
    status: 200,
    json: async () => body,
    blob: async () => new Blob(["file"]),
    headers: new Headers(),
  };
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const patches = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([url, init]) => [url, JSON.parse(String(init?.body))]);

describe("Factory catalog translation editor", () => {
  it("saves Arabic product and category text on the existing records only", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FactoryCatalogTranslationEditor />
      </QueryClientProvider>
    );
    await user.click(screen.getByRole("button", { name: "Edit Arabic translations" }));
    const save = screen.getByRole("button", { name: "Save product translation" });
    expect(save).toBeDisabled();

    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(await screen.findByRole("option", { name: "HMD10001 — Shirts" }));
    expect(screen.getByLabelText("Arabic product name")).toHaveValue("قمصان");
    await user.type(screen.getByLabelText("Arabic description"), "قمصان صيفية");
    await user.click(save);
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0]).toEqual(["/api/factory/bale-products/5", { nameAr: "قمصان", descriptionAr: "قمصان صيفية" }]);

    await user.click(screen.getByRole("tab", { name: "Category" }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(await screen.findByRole("option", { name: "Cream Summer" }));
    await user.type(screen.getByLabelText("Arabic category name"), "  كريم صيفي ");
    await user.click(screen.getByRole("button", { name: "Save category translation" }));
    await waitFor(() => expect(patches()).toHaveLength(2));
    expect(patches()[1]).toEqual(["/api/factory/categories/8", { nameAr: "كريم صيفي" }]);
  });
});

describe("Factory invoice detail exports", () => {
  it("downloads English and Arabic invoices, loading lists and no-charge PDFs for the open invoice", async () => {
    // The detail page's price-comparison button reads access through React Query (#3595).
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FactoryInvoiceDetailBilingual />
      </QueryClientProvider>
    );
    expect(screen.getByTestId("invoice-detail")).toBeInTheDocument();
    for (const label of [
      "Export Excel (English)",
      "Export Excel (فاتورة عربية)",
      "Export Excel (English Loading List)",
      "Export Excel (قائمة تحميل عربية)",
      "Export PDF (English)",
      "Export PDF (فاتورة عربية)",
      "Export PDF (English — No Charges)",
      "Export PDF (عربي — بدون رسوم)",
    ]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
    }
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(8));
    expect(mocks.downloadFromUrl.mock.calls.map(([url]) => url)).toEqual(
      [
        "export-excel?lang=en",
        "export-excel?lang=ar",
        "pending-export?lang=en",
        "pending-export?lang=ar",
        "export-pdf?lang=en",
        "export-pdf?lang=ar",
        "export-pdf?lang=en&noCharges=1",
        "export-pdf?lang=ar&noCharges=1",
      ].map((path) => `/api/factory/customer-orders/42/${path}`)
    );
  });
});

describe("Factory document actions on the loading scan", () => {
  it("serves the loading-scan page and stays hidden elsewhere", async () => {
    mocks.location = "/factory/invoices/42/loading-scan";
    render(<FactoryBilingualDocumentActions />);
    for (const button of screen.getAllByRole("button").filter((item) => item.textContent?.trim())) {
      fireEvent.click(button);
    }
    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
        "/api/factory/customer-orders/42/pending-export?lang=ar"
      )
    );
    cleanup();

    mocks.location = "/factory/invoices/42";
    const { container } = render(<FactoryBilingualDocumentActions />);
    expect(container).toBeEmptyDOMElement();
  });
});
