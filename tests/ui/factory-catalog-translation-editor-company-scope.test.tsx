/**
 * The Arabic catalog translation editor caches products and categories per
 * company: opened under another company it never offers the previous
 * company's products while the new company's catalog loads.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const company = vi.hoisted(() => ({ current: { id: 7 } as { id: number } }));
vi.mock("@/contexts/CompanyContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
  useOptionalCompany: () => ({ selectedCompany: company.current }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { FactoryCatalogTranslationEditor } from "@/components/FactoryCatalogTranslationEditor";

const productsByCompany: Record<number, Array<{ id: number; articleCode: string; nameEn: string }>> = {
  7: [{ id: 1, articleCode: "HMD-A", nameEn: "Company A shirts" }],
  8: [{ id: 2, articleCode: "HMD-B", nameEn: "Company B jeans" }],
};
let releaseCompanyB: () => void = () => undefined;

beforeEach(() => {
  company.current = { id: 7 };
  const gate = new Promise<void>((resolve) => {
    releaseCompanyB = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const companyId = company.current.id;
      if (url.startsWith("/api/factory/bale-products")) {
        if (companyId === 8) await gate;
        return new Response(JSON.stringify(productsByCompany[companyId]), { status: 200 });
      }
      if (url.startsWith("/api/factory/categories")) return new Response("[]", { status: 200 });
      return new Response("{}", { status: 404 });
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openProductPicker(client: QueryClient) {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <FactoryCatalogTranslationEditor />
    </QueryClientProvider>
  );
  await user.click(screen.getByRole("button", { name: "Edit Arabic translations" }));
  await user.click(screen.getAllByRole("combobox")[0]);
  return user;
}

describe("catalog translation editor per company", () => {
  it("does not offer the previous company's products while the new company's catalog loads", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await openProductPicker(client);
    expect(await screen.findByRole("option", { name: "HMD-A — Company A shirts" })).toBeInTheDocument();
    cleanup();

    company.current = { id: 8 };
    await openProductPicker(client);
    expect(screen.queryByRole("option", { name: "HMD-A — Company A shirts" })).not.toBeInTheDocument();
    releaseCompanyB();
    await waitFor(() =>
      expect(client.getQueryData(["/api/factory/bale-products", 8, "translation-editor"])).toEqual(productsByCompany[8])
    );
    expect(client.getQueryData(["/api/factory/bale-products", 7, "translation-editor"])).toEqual(productsByCompany[7]);
  });
});
