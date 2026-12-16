import { afterEach, describe, expect, it } from "vitest";
import { purgeUnsafeFactoryLoadingScans } from "../client/src/lib/factoryOfflineQueueSafety";

describe("unsafe offline loading scan cleanup", () => {
  const originalWindow: unknown = Reflect.get(globalThis, "window");
  const originalCustomEvent: unknown = Reflect.get(globalThis, "CustomEvent");

  afterEach(() => {
    if (originalWindow === undefined) Reflect.deleteProperty(globalThis, "window");
    else Reflect.set(globalThis, "window", originalWindow);

    if (originalCustomEvent === undefined) Reflect.deleteProperty(globalThis, "CustomEvent");
    else Reflect.set(globalThis, "CustomEvent", originalCustomEvent);
  });

  it("removes deferred bale-allocation POSTs but preserves unrelated actions", () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };

    Reflect.set(
      globalThis,
      "CustomEvent",
      class {
        constructor(
          public type: string,
          public init?: unknown
        ) {}
      }
    );
    Reflect.set(globalThis, "window", {
      localStorage,
      dispatchEvent: () => true,
    });

    localStorage.setItem(
      "erp_offline_queue",
      JSON.stringify([
        {
          id: "unsafe",
          method: "POST",
          url: "/api/factory/customer-orders/123/bales",
          body: "{}",
          status: "pending",
        },
        {
          id: "safe-delete",
          method: "DELETE",
          url: "/api/factory/customer-orders/123/bales/456",
          body: "",
          status: "pending",
        },
        {
          id: "safe-voucher",
          method: "POST",
          url: "/api/factory/vouchers",
          body: "{}",
          status: "pending",
        },
      ])
    );

    expect(purgeUnsafeFactoryLoadingScans()).toBe(1);

    const remaining = JSON.parse(localStorage.getItem("erp_offline_queue") || "[]") as Array<{ id: string }>;
    expect(remaining.map((item) => item.id)).toEqual(["safe-delete", "safe-voucher"]);
  });
});
