/**
 * Frontend startup boundaries, observed by module evaluation: importing a
 * module evaluates only its static import graph, so a stubbed module that
 * records its first load shows whether it is statically reachable.
 *
 * The production build enforces the heavy-library and deferred-overlay
 * boundaries itself (build/viteInitialChunkAuditPlugin.ts, exercised in
 * tests/initial-chunk-audit-plugin.test.ts). This suite covers the rest: the
 * public Login page and native authentication libraries stay off the
 * authenticated startup path, the screen-feed capture engine and the heavy
 * report/POS detail pages load on demand, English never starts the DOM
 * translation runtime, other languages watch only body-level portals, KPI
 * primitives are memoized, the Bale Arabic bridge syncs on animation frames
 * rather than a timer, and table virtualization starts above 120 rows.
 */
import React from "react";
import { cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => new Set<string>());
const record = vi.hoisted(() => (name: string, exports: Record<string, unknown> = {}) => () => {
  loaded.add(name);
  return { default: () => null, ...exports };
});

vi.mock("@/pages/Login", record("Login"));
vi.mock("@capacitor/core", record("@capacitor/core", { Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/preferences", record("@capacitor/preferences", { Preferences: {} }));
vi.mock("@aparajita/capacitor-biometric-auth", record("@aparajita/capacitor-biometric-auth", { BiometricAuth: {} }));
vi.mock("@simplewebauthn/browser", record("@simplewebauthn/browser"));
vi.mock("@/hooks/screen-feed-capture-engine", record("screen-feed-capture-engine"));
vi.mock("@/pages/stock-in-sales-report/StockInSalesReport", record("StockInSalesReport"));
vi.mock("@/pages/pos/POSContainerDetail", async (importOriginal) => {
  loaded.add("POSContainerDetail");
  return importOriginal();
});
vi.mock("@/lib/excelHelper", record("excelHelper"));
vi.mock("@/components/ApplicationInterfaceTranslator", async (importOriginal) => {
  loaded.add("ApplicationInterfaceTranslator");
  return importOriginal();
});

beforeEach(() => {
  loaded.clear();
  vi.resetModules();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("startup module boundaries", () => {
  it("keeps the public Login page out of the application's static graph", async () => {
    await import("@/App");
    expect(loaded.has("Login")).toBe(false);
  });

  it("loads native and passkey authentication libraries only on demand", async () => {
    vi.doUnmock("@/pages/Login");
    await import("@/pages/Login");
    await import("@/lib/biometricCredentials");
    expect(
      [...loaded].filter(
        (name) => name.startsWith("@capacitor") || name.startsWith("@aparajita") || name.startsWith("@simplewebauthn")
      )
    ).toEqual([]);
  });

  it("loads the screen-feed capture engine only when a capture starts", async () => {
    await import("@/hooks/use-screen-feed");
    expect(loaded.has("screen-feed-capture-engine")).toBe(false);
  });

  it("keeps export-heavy report and POS detail pages lazy, and the POS detail's Excel on demand", async () => {
    await import("@/routes/ErpRoutes");
    await import("@/routes/PosRoutes");
    expect(loaded.has("StockInSalesReport")).toBe(false);
    expect(loaded.has("POSContainerDetail")).toBe(false);

    await import("@/pages/pos/POSContainerDetail");
    expect(loaded.has("excelHelper")).toBe(false);
  });

  it("does not load the DOM translation runtime with the language provider", async () => {
    await import("@/contexts/ApplicationLanguageContext");
    expect(loaded.has("ApplicationInterfaceTranslator")).toBe(false);
  });
});

describe("DOM translation runtime", () => {
  it("does nothing in English and watches only body-level portals otherwise", async () => {
    const { ApplicationInterfaceTranslator } = await import("@/components/ApplicationInterfaceTranslator");
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    const observe = vi.spyOn(MutationObserver.prototype, "observe");
    try {
      const english = render(<ApplicationInterfaceTranslator language="en" />);
      expect(observe).not.toHaveBeenCalled();
      english.unmount();

      render(<ApplicationInterfaceTranslator language="fr" />);
      const bodyObservers = observe.mock.calls.filter(([target]) => target === document.body);
      expect(bodyObservers.map(([, options]) => options)).toEqual([{ childList: true }]);
    } finally {
      root.remove();
    }
  });
});

describe("render cost", () => {
  it("memoizes the reusable KPI primitives", async () => {
    const memo = Symbol.for("react.memo");
    const { StatCard } = await import("@/components/StatCard");
    const { KPICard } = await import("@/components/KPICard");
    const { FactoryKpiCard } = await import("@/components/FactoryKpiCard");
    for (const component of [StatCard, KPICard, FactoryKpiCard]) {
      expect((component as unknown as { $$typeof: symbol }).$$typeof).toBe(memo);
    }
  });

  it("syncs the Bale Arabic edit bridge on animation frames, not a polling timer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 200 }))
    );
    const interval = vi.spyOn(window, "setInterval");
    const { BaleProductArabicEditBridge } = await import("@/components/BaleProductArabicEditBridge");
    render(<BaleProductArabicEditBridge />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    await new Promise((resolve) => setTimeout(resolve, 50));
    // No polling timer (jsdom backs requestAnimationFrame with a ~16 ms interval itself).
    expect(interval.mock.calls.filter(([, delay]) => Number(delay) >= 100)).toEqual([]);
    dialog.remove();
    vi.unstubAllGlobals();
  });

  it("starts virtualizing tables only above 120 rows by default", async () => {
    const { useBoundedTableRows } = await import("@/hooks/useBoundedTableRows");
    const at = (rowCount: number) => renderHook(() => useBoundedTableRows({ rowCount, rowHeight: 32 })).result.current;
    expect(at(120).virtualized).toBe(false);
    expect(at(121).virtualized).toBe(true);
  });
});
