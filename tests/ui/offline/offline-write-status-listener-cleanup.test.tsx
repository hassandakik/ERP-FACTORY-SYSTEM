import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/offline/offlineReadCache", () => ({ getVerifiedOfflineReadScope: () => null }));
vi.mock("@/lib/offline/durableOutbox", () => ({ listOfflineOperations: () => Promise.resolve([]) }));

import { OfflineWriteStatusPanel } from "@/components/OfflineWriteStatusPanel";

afterEach(() => vi.restoreAllMocks());

describe("OfflineWriteStatusPanel listener cleanup", () => {
  it("removes exactly the listeners it added when it unmounts", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const view = render(<OfflineWriteStatusPanel />);
    const added = add.mock.calls
      .filter(([type]) => ["erp:sync", "erp:offline-read-scope-verified", "focus"].includes(type))
      .map(([type, listener]) => ({ type, listener }));
    expect(added).toHaveLength(3);
    view.unmount();
    for (const { type, listener } of added) {
      expect(remove.mock.calls.some(([t, l]) => t === type && l === listener)).toBe(true);
    }
  });
});
