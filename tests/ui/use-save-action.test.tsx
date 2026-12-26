import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSaveAction } from "@/hooks/use-save-action";
import { useToast } from "@/hooks/use-toast";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { queryClient } from "@/lib/queryClient";
import { STALE_DOCUMENT_CODE } from "@/lib/voucherEditVersion";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

/** The save under test next to the message the app is showing. */
function renderSave(options: Parameters<typeof useSaveAction<{ id: number }, { name: string }>>[0]) {
  return renderHook(() => ({ save: useSaveAction(options), message: useToast().toasts[0] }), { wrapper });
}

describe("useSaveAction", () => {
  const refreshed = vi.spyOn(queryClient, "invalidateQueries");
  beforeEach(() => void refreshed.mockClear());
  afterEach(() => queryClient.clear());

  it("refreshes the lists, shows the message and then closes", async () => {
    const onSaved = vi.fn();
    const { result } = renderSave({
      mutationFn: async ({ name }) => ({ id: name.length }),
      invalidate: (data) => [["/api/things"], { queryKey: ["/api/things", data.id], exact: true }],
      success: (data, { name }) => ({ title: "Thing saved", description: `${name} is number ${data.id}` }),
      onSaved,
      errorTitle: "Save failed",
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 4 }, { name: "Bale" }));
    expect(refreshed.mock.calls.map(([filters]) => filters)).toEqual([
      { queryKey: ["/api/things"] },
      { queryKey: ["/api/things", 4], exact: true },
    ]);
    expect(result.current.message).toMatchObject({ title: "Thing saved", description: "Bale is number 4" });
  });

  it("shows the server's reason, or the fallback when there is none, and keeps the form open", async () => {
    const onSaved = vi.fn();
    const mutationFn = vi.fn().mockRejectedValueOnce(new Error("Name is taken")).mockRejectedValueOnce(new Error(""));
    const { result } = renderSave({ mutationFn, onSaved, errorTitle: "Save failed", errorFallback: "Try again" });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.description).toBe("Name is taken"));
    expect(result.current.message).toMatchObject({ title: "Save failed", variant: "destructive" });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.description).toBe("Try again"));
    expect(onSaved).not.toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();
  });

  it("says someone else saved the document when the server refuses an old version", async () => {
    const stale = Object.assign(new Error("Version mismatch"), { code: STALE_DOCUMENT_CODE });
    const { result } = renderSave({ mutationFn: () => Promise.reject(stale), errorTitle: "Update failed" });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.title).toBe("Update failed"));
    expect(result.current.message?.description).toBe(applicationEnglishTranslations["document.staleEdit"]);
  });

  it("does not replace the message for a change kept on this device while offline", async () => {
    const queued = Object.assign(new Error("Queued"), { name: "OfflineQueued", description: "Sale 12" });
    const { result } = renderSave({
      mutationFn: () => Promise.reject(queued),
      errorTitle: "Save failed",
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.save.isError).toBe(true));
    expect(result.current.message?.description).toContain("Sale 12");
    expect(result.current.message?.title).not.toBe("Save failed");
  });
});
