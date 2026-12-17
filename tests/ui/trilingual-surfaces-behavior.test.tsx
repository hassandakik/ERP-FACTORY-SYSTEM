/**
 * Trilingual surfaces observed by rendering and calling them: the historical
 * document actions request English, Arabic and French files; the French catalog
 * manager opens in French with its translation-status filter; and the shared
 * accounting/document dictionary translates the reviewed labels into Arabic and
 * French. Business values staying untranslated is covered by
 * tests/ui/application-interface-translator-runtime.test.ts, the French catalog
 * routes by tests/factory-french-catalog-routes-coverage.test.ts.
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("wouter", () => ({ useLocation: () => ["/factory/sales/pending-invoices/42/verify", vi.fn()] }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: vi.fn() }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "fr", t: (text: string) => text }),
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

import { FactoryBilingualDocumentActions } from "@/components/FactoryBilingualDocumentActions";
import { FactoryFrenchCatalogManager } from "@/components/FactoryFrenchCatalogManager";
import { translateAccountingDocumentText } from "@/i18n/accountingDocumentTranslations";

const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({
  ok: true,
  status: 200,
  json: async () => [],
  blob: async () => new Blob(["file"]),
  headers: new Headers(),
}));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("historical document actions", () => {
  it("downloads the invoice, Excel and loading list in English, Arabic and French", async () => {
    render(<FactoryBilingualDocumentActions />);
    const buttons = screen.getAllByRole("button").filter((button) => button.textContent?.trim());
    for (const button of buttons) fireEvent.click(button);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(9));

    const requested = fetchMock.mock.calls.map(([url]) => String(url));
    for (const lang of ["en", "ar", "fr"]) {
      for (const path of ["export-pdf", "export-excel", "pending-export"]) {
        expect(requested, `${path} ${lang}`).toContain(`/api/factory/customer-orders/42/${path}?lang=${lang}`);
      }
    }
  });
});

describe("French catalog manager", () => {
  it("loads the French catalog and offers the translation-status filter in French", async () => {
    render(<FactoryFrenchCatalogManager />);
    fireEvent.click(screen.getByRole("button", { name: /Gérer les traductions françaises/ }));
    expect(await screen.findByText("Traductions françaises du catalogue")).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/factory/french-catalog?"))).toBe(true)
    );
    expect(screen.getByRole("combobox", { name: "Statut de traduction" })).toBeInTheDocument();
  });
});

describe("accounting and document dictionary", () => {
  it("translates the reviewed accounting, error and export labels into Arabic and French", () => {
    for (const label of [
      "Chart of Accounts",
      "General Ledger",
      "Trial Balance",
      "Journal Entry",
      "Payment Voucher",
      "Receipt Voucher",
      "Debit",
      "Credit",
      "Opening Balance",
      "Closing Balance",
      "Validation failed",
      "Permission denied",
      "Export failed",
      "Import failed",
      "Print failed",
      "Export PDF",
      "Download Excel",
      "Print Preview",
      "Send via WhatsApp",
    ]) {
      for (const language of ["ar", "fr"] as const) {
        const translated = translateAccountingDocumentText(label, language);
        expect(translated, `${label} (${language})`).toBeTruthy();
        expect(translated, `${label} (${language})`).not.toBe(label);
      }
    }
  });
});
