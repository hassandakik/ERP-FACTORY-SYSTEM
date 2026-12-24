/** The unsaved-form draft: saved after a pause, offered back, and thrown away on request. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1"));
import { useFormDraft } from "@/hooks/useFormDraft";
import * as drafts from "@/lib/offlineDraft";

let stored: drafts.DraftRecord | null;
const options = { entityType: "voucher", mode: "erp" as const, companyId: 1, debounceMs: 20 };

beforeEach(() => {
  stored = null;
  vi.spyOn(drafts, "loadDraft").mockImplementation(async () => stored);
  vi.spyOn(drafts, "saveDraft").mockImplementation(async (_type, _mode, data, label) => {
    stored = {
      id: 4,
      entityType: "voucher",
      mode: "erp",
      companyId: 1,
      locationId: null,
      data,
      label,
      savedAt: Date.now() - 5000,
    };
  });
  vi.spyOn(drafts, "deleteDraft").mockImplementation(async () => {
    stored = null;
  });
});
afterEach(() => vi.restoreAllMocks());

describe("useFormDraft", () => {
  it("saves only the latest entry after a pause, then discards it", async () => {
    const { result } = renderHook(() => useFormDraft(options));
    act(() => {
      result.current.scheduleSave({ amount: 1 });
      result.current.scheduleSave({ amount: 2 });
    });
    await waitFor(() => expect(result.current.hasDraft).toBe(true));
    expect(drafts.saveDraft).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ draft: { data: { amount: 2 } }, draftAge: "5s ago", isSaving: false });
    await act(() => result.current.discardDraft());
    expect(result.current.hasDraft).toBe(false);
    await act(() => result.current.discardDraft());
    expect(drafts.deleteDraft).toHaveBeenCalledTimes(1);
  });

  it("does nothing when switched off or without a company", async () => {
    for (const off of [{ enabled: false }, { companyId: null }]) {
      const { result, unmount } = renderHook(() => useFormDraft({ ...options, ...off }));
      act(() => result.current.scheduleSave({ amount: 1 }));
      await act(() => result.current.saveNow({ amount: 1 }));
      unmount();
    }
    expect(drafts.saveDraft).not.toHaveBeenCalled();
    expect(drafts.loadDraft).not.toHaveBeenCalled();
  });
});
