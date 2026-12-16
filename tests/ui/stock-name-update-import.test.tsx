/**
 * The rename-by-code import previews every row against current item codes,
 * ignores unknown codes without blocking, blocks on duplicate or invalid rows,
 * and sends only the ready renames. It is offered from the Stock Items import
 * dialog. The server side is tests/stock-item-name-update-by-code-http.test.ts.
 */
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sheet = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));
const apiRequest = vi.hoisted(() => vi.fn(async () => ({ json: async () => ({ updated: 1 }) })));
vi.mock("@/lib/excelHelper", () => ({
  read: async () => ({ SheetNames: ["S"], Sheets: { S: {} } }),
  utils: {
    sheet_to_json: () => sheet.rows,
    json_to_sheet: () => ({}),
    book_new: () => ({}),
    book_append_sheet: () => undefined,
  },
  writeFile: async () => undefined,
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 7 } }) }));

import { StockNameUpdateImport } from "@/components/StockNameUpdateImport";

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(
    ["/api/stock-items/light"],
    [
      { id: 1, code: "A-1", name: "Old A" },
      { id: 2, code: "B-2", name: "Same B" },
      { id: 3, code: "C-3", name: "Old C" },
    ]
  );
  render(
    <QueryClientProvider client={client}>
      <StockNameUpdateImport />
    </QueryClientProvider>
  );
}

async function upload(rows: Array<Record<string, unknown>>) {
  sheet.rows = rows;
  const input = screen.getByTestId("input-update-stock-names-file") as HTMLInputElement;
  const file = new File(["x"], "names.xlsx");
  Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(1) });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("stock item rename import", () => {
  beforeEach(() => apiRequest.mockClear());
  it("previews each row, ignores unknown codes and applies only the ready renames", async () => {
    mount();
    expect(screen.getByText('Required columns: "Code" and "New Name".')).toBeInTheDocument();
    await upload([
      { Code: "A-1", "New Name": "New A" },
      { Code: "B-2", "New Name": "Same B" },
      { Code: "Z-9", "New Name": "Ghost" },
    ]);
    await screen.findByText("Ignored — code not found");
    const apply = screen.getByTestId("button-update-stock-names-by-code");
    expect(apply).toHaveTextContent("Apply 1 Name Changes");
    expect(apply).not.toBeDisabled();

    // useMutation adopts the latest mutationFn in an effect; let it run first.
    await act(async () => undefined);
    fireEvent.click(apply);
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("POST", "/api/stock-items/update-names-by-code", {
        rows: [{ code: "A-1", newName: "New A" }],
      })
    );
  });

  it("blocks the apply while a code is duplicated", async () => {
    mount();
    await upload([
      { Code: "A-1", "New Name": "First" },
      { Code: "a-1", "New Name": "Second" },
      { Code: "C-3", "New Name": "New C" },
    ]);
    expect((await screen.findAllByText("Duplicate code")).length).toBe(2);
    expect(screen.getByTestId("button-update-stock-names-by-code")).toBeDisabled();
  });
});

describe("Stock Items import dialog", () => {
  it("offers the rename flow under Items / Names", async () => {
    const { CombinedImportDialog } = await import("@/components/CombinedImportDialog");
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
    });
    render(
      <QueryClientProvider client={client}>
        <CombinedImportDialog open onOpenChange={() => undefined} />
      </QueryClientProvider>
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Items / Names" }));
    fireEvent.click(screen.getByRole("tab", { name: "Items / Names" }));
    expect(await screen.findByTestId("input-update-stock-names-file")).toBeInTheDocument();
  });
});
