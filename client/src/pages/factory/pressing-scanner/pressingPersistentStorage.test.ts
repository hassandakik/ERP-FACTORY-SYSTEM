import { describe, expect, it, vi } from "vitest";
import { requestPersistentPressingStorage } from "./pressingPersistentStorage";

describe("requestPersistentPressingStorage", () => {
  it("asks the browser to persist storage and reports the answer", async () => {
    const granted = { persist: vi.fn(async () => true), persisted: vi.fn(async () => false) };
    expect(await requestPersistentPressingStorage(granted)).toBe("persisted");
    expect(granted.persist).toHaveBeenCalledTimes(1);

    const refused = { persist: vi.fn(async () => false) };
    expect(await requestPersistentPressingStorage(refused)).toBe("not-persisted");
  });

  it("does not ask again when storage is already persistent", async () => {
    const already = { persist: vi.fn(async () => true), persisted: vi.fn(async () => true) };
    expect(await requestPersistentPressingStorage(already)).toBe("persisted");
    expect(already.persist).not.toHaveBeenCalled();
  });

  it("reports an unsupported browser and a failing request without throwing", async () => {
    expect(await requestPersistentPressingStorage(undefined)).toBe("unsupported");
    const failing = { persist: vi.fn(async () => Promise.reject(new Error("blocked"))) };
    expect(await requestPersistentPressingStorage(failing)).toBe("not-persisted");
  });
});
