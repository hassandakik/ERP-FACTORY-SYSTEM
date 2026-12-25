import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { useEditSourceQuery } from "./use-edit-source-query";

const KEY = ["/api/purchase-orders/7"];

function openForm(queryFn: () => Promise<{ editVersion: string }>) {
  // The app default for reference data: a cached copy is reused on mount.
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false, retry: false } } });
  client.setQueryData(KEY, { editVersion: "before-save" });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useEditSourceQuery({ queryKey: KEY, queryFn }), { wrapper });
}

describe("useEditSourceQuery", () => {
  it("holds a cached copy back until the document has been read again", async () => {
    let answer: (value: { editVersion: string }) => void = () => undefined;
    const { result } = openForm(() => new Promise((resolve) => (answer = resolve)));
    expect(result.current).toMatchObject({ data: undefined, isLoading: true });
    await waitFor(() => expect(answer.length).toBe(1));
    act(() => answer({ editVersion: "after-save" }));
    await waitFor(() => expect(result.current.data).toEqual({ editVersion: "after-save" }));
    expect(result.current.isLoading).toBe(false);
  });

  it("falls back to the cached copy when the read fails", async () => {
    const read = vi.fn().mockRejectedValue(new Error("offline"));
    const { result } = openForm(read);
    await waitFor(() => expect(result.current.data).toEqual({ editVersion: "before-save" }));
    expect(read).toHaveBeenCalledTimes(1);
  });
});
