import * as companyContext from "@/contexts/CompanyContext";
import * as uploads from "@/pages/poimport/PropertiesIntercompanyPOImportTypes";
import * as requests from "@/lib/queryClient";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import type { ReactNode } from "react";
import { usePropertiesIntercompanyPOImportState } from "@/pages/poimport/usePropertiesIntercompanyPOImportState";

const state = { company: 1, post: vi.spyOn(uploads, "postForm") };
vi.spyOn(companyContext, "useCompany").mockImplementation(
  () =>
    ({ selectedCompany: { companyType: "properties", role: "Admin", id: state.company } }) as ReturnType<
      typeof companyContext.useCompany
    >
);
vi.spyOn(requests.queryClient, "invalidateQueries").mockResolvedValue(undefined);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const workbook = { sha256: "abc", containers: [{ containerNumber: "BOX", chargesTotal: 0 }] };
const review = { fileSha256: "abc", sourceCompanyId: 1, rows: [] };
async function start() {
  state.company = 1;
  state.post.mockReset().mockResolvedValueOnce(workbook).mockResolvedValue(review);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        destinations: [{ id: 4 }, { id: 5 }],
        suppliers: [{ id: 2, companyId: 1 }],
        policies: [{ id: 37, destinationCompanyId: 4, tradeEnabled: true }],
      })
    )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const hook = renderHook(usePropertiesIntercompanyPOImportState, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const { result } = hook;
  await waitFor(() => expect(result.current.setup).toBeDefined());
  const selectedFile = new File(["first"], "data.xlsx");
  act(() => {
    result.current.changeFile(selectedFile);
    result.current.setSupplierId("2");
    result.current.changeDefault("4");
  });
  await act(async () => {
    await result.current.previewMutation.mutateAsync({ selectedFile, requestedCompanyId: 1 });
  });
  return hook;
}
it.each(["company", "supplier", "destination", "file"])("drops the verified review on %s change", async (field) => {
  const { result, rerender } = await start();
  await act(async () => {
    await result.current.verifyStockMutation.mutateAsync({
      requestedCompanyId: 1,
      signature: result.current.stockSignature,
    });
  });
  expect(result.current.currentStockReview).toEqual(review);
  act(() => {
    if (field === "company") {
      state.company = 8;
      rerender();
    }
    if (field === "supplier") result.current.setSupplierId("9");
    if (field === "destination") result.current.changeDefault("5");
    if (field === "file") result.current.changeFile(new File(["second"], "data.xlsx"));
  });
  expect(result.current.currentStockReview).toBeNull();
});
it("ignores a late preview for a replaced workbook", async () => {
  const { result } = await start();
  let finish!: (data: typeof workbook) => void;
  state.post.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const selectedFile = result.current.file;
  if (!selectedFile) throw new Error("Missing test file");
  act(() => result.current.previewMutation.mutate({ selectedFile, requestedCompanyId: 1 }));
  await waitFor(() => expect(finish).toBeDefined());
  act(() => result.current.changeFile(new File(["new"], "data.xlsx")));
  finish(workbook);
  await waitFor(() => expect(result.current.previewMutation.isSuccess).toBe(true));
  expect(result.current.preview).toBeNull();
  expect(result.current.readyToPost).toBe(false);
});
it("posts the original file once using the enabled destination relationship", async () => {
  const { result } = await start();
  const file = result.current.file;
  state.post.mockResolvedValueOnce({ created: 1 });
  await act(async () => {
    await result.current.importMutation.mutateAsync(1);
  });
  expect(state.post).toHaveBeenCalledTimes(2);
  const [url, body] = state.post.mock.calls[1];
  expect(url).toBe("/api/intercompany-container-trading/import");
  expect(body.get("file")).toBe(file);
  expect(body.get("externalSupplierId")).toBe("2");
  const selections = body.get("selections");
  if (typeof selections !== "string") throw new Error("Expected selections to be posted as JSON text");
  expect(JSON.parse(selections)).toEqual([{ containerNumber: "BOX", relationshipId: 37, chargesConfirmed: true }]);
  expect(result.current.readyToPost).toBe(false);
});
it.each([
  { ...review, sourceCompanyId: 2 },
  { ...review, fileSha256: "other" },
])("rejects mismatched evidence %o", async (data) => {
  const { result } = await start();
  state.post.mockResolvedValueOnce(data);
  await act(async () => {
    await result.current.verifyStockMutation.mutateAsync({
      requestedCompanyId: 1,
      signature: result.current.stockSignature,
    });
  });
  expect(result.current.currentStockReview).toBeNull();
});
