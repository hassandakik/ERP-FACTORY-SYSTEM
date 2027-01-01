import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shownOnScreen, useSaveAction } from "@/hooks/use-save-action";
import { useToast } from "@/hooks/use-toast";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { queryClient } from "@/lib/queryClient";
import { refreshGroups, refreshLists, refreshListsAndWait } from "@/lib/refreshGroups";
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

  it("shows a whole message chosen by the failure, or none when the screen shows it", async () => {
    const mutationFn = vi.fn().mockRejectedValueOnce(new Error("Approve first")).mockRejectedValueOnce(new Error("x"));
    const { result } = renderSave({
      mutationFn,
      errorTitle: (error) =>
        error.message === "Approve first" ? { title: "Approval needed", description: "Ask a manager" } : undefined,
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.title).toBe("Approval needed"));
    expect(result.current.message).toMatchObject({ description: "Ask a manager" });
    expect(result.current.message?.variant).toBeUndefined();
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.save.error?.message).toBe("x"));
    expect(result.current.message?.title).toBe("Approval needed");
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

  it("clears the old error as it starts, and leaves the reason to a screen that shows it", async () => {
    const steps: string[] = [];
    const { result } = renderSave({
      onStart: ({ name }) => steps.push(`start ${name}`),
      mutationFn: () => {
        steps.push("send");
        return Promise.reject(new Error("Name is taken"));
      },
      errorTitle: shownOnScreen,
      onFailed: (error) => steps.push(`failed ${error.message}`),
    });
    const before = result.current.message;
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.save.isError).toBe(true));
    expect(steps).toEqual(["start Bale", "send", "failed Name is taken"]);
    expect(result.current.message).toBe(before);
  });

  it("runs onAccepted before the lists are loaded and onSaved after", async () => {
    let finishRefresh: () => void = () => undefined;
    refreshed.mockImplementationOnce(() => new Promise<void>((resolve) => (finishRefresh = resolve)));
    const onAccepted = vi.fn();
    const onSaved = vi.fn();
    const { result } = renderSave({
      mutationFn: async () => ({ id: 1 }),
      onAccepted,
      invalidate: [["/api/things"]],
      waitForRefresh: true,
      onSaved,
      errorTitle: "Save failed",
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith({ id: 1 }, { name: "Bale" }));
    expect(onSaved).not.toHaveBeenCalled();
    act(() => finishRefresh());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 1 }, { name: "Bale" }));
  });

  it("lets a caller wait for the lists", async () => {
    let finishRefresh: () => void = () => undefined;
    refreshed.mockImplementationOnce(() => new Promise<void>((resolve) => (finishRefresh = resolve)));
    const done = vi.fn();
    const waiting = refreshListsAndWait([["/api/things"], {}]).then(done);
    expect(refreshed.mock.calls.map(([filters]) => filters)).toEqual([{ queryKey: ["/api/things"] }, {}]);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    finishRefresh();
    await waiting;
    expect(done).toHaveBeenCalled();
  });

  it("stays busy until the lists are loaded again when asked to", async () => {
    let finishRefresh: () => void = () => undefined;
    refreshed.mockImplementationOnce(() => new Promise<void>((resolve) => (finishRefresh = resolve)));
    const onSaved = vi.fn();
    const { result } = renderSave({
      mutationFn: async () => ({ id: 1 }),
      invalidate: refreshGroups.factoryAdvances,
      waitForRefresh: true,
      success: "Thing saved",
      onSaved,
      errorTitle: "Save failed",
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(refreshed).toHaveBeenCalledTimes(2));
    expect(result.current.save.isPending).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => finishRefresh());
    await waitFor(() => expect(result.current.save.isSuccess).toBe(true));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.message?.title).toBe("Thing saved");
  });

  it("shows a red message when only part of the work was done, and none when there is nothing to say", async () => {
    const { result } = renderSave({
      mutationFn: async ({ name }) => ({ id: name.length }),
      success: (data) => (data.id > 3 ? { title: "Some were not saved", variant: "destructive" } : undefined),
      errorTitle: "Save failed",
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.title).toBe("Some were not saved"));
    expect(result.current.message?.variant).toBe("destructive");
    const shown = result.current.message?.id;
    await act(async () => void (await result.current.save.mutateAsync({ name: "Kg" })));
    expect(result.current.message?.id).toBe(shown);
  });

  it("words the reason and tells the screen about every failure", async () => {
    const onFailed = vi.fn();
    const queued = Object.assign(new Error("Queued"), { name: "OfflineQueued" });
    const mutationFn = vi.fn().mockRejectedValueOnce(new Error("E12")).mockRejectedValueOnce(queued);
    const { result } = renderSave({
      mutationFn,
      errorTitle: "Save failed",
      errorText: (error) => `Reason ${error.message}`,
      onFailed,
    });
    act(() => result.current.save.mutate({ name: "Bale" }));
    await waitFor(() => expect(result.current.message?.description).toBe("Reason E12"));
    act(() => result.current.save.mutate({ name: "Kilo" }));
    await waitFor(() => expect(onFailed).toHaveBeenCalledTimes(2));
    expect(onFailed.mock.calls[1]).toEqual([queued, { name: "Kilo" }]);
    expect(result.current.message?.title).not.toBe("Save failed");
  });
});

describe("refreshLists", () => {
  it("loads every list of a group again", () => {
    const refreshed = vi.spyOn(queryClient, "invalidateQueries").mockClear();
    refreshLists(refreshGroups.stockItems);
    expect(refreshed.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(refreshGroups.stockItems);
  });
});
