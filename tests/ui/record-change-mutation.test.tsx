import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as company from "@/contexts/CompanyContext";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";

afterEach(() => {
  vi.restoreAllMocks();
});

it.each(["View Only", "Create Only"])("blocks existing-record changes after switching to %s", async (role) => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const active = vi.fn().mockReturnValue({ selectedCompany: { role: "Owner" } });
  vi.spyOn(company, "useOptionalCompany").mockImplementation(active);
  const write = vi.fn(async (id: number) => id);
  const { result, rerender } = renderHook(() => useRecordChangeMutation({ mutationFn: write }), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await act(async () => {
    expect(await result.current.mutateAsync(42)).toBe(42);
  });
  active.mockReturnValue({ selectedCompany: { role } });
  rerender();
  await act(async () => {
    await expect(result.current.mutateAsync(43)).rejects.toThrow(/cannot change/);
  });
  expect(write).toHaveBeenCalledTimes(1);
  client.clear();
});
