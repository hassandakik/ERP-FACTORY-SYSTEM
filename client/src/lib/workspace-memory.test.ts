import { afterEach, describe, expect, it, vi } from "vitest";
import { limitVisits } from "@/hooks/use-workspace-memory";
import { clearViewFields, pruneForward, readViewField, saveViewField } from "./workspace-memory";

afterEach(() => {
  clearViewFields();
  vi.unstubAllGlobals();
});

describe("workspace memory limits", () => {
  const pages = Array.from({ length: 10 }, (_, i) => ({ key: String(i) }));
  it.each([
    [2, 3],
    [4, 4],
    [8, 7],
  ])("keeps recent visits on a %i GB device", (deviceMemory, count) => {
    vi.stubGlobal("navigator", { deviceMemory });
    expect(limitVisits(pages, new Map())).toEqual(pages.slice(0, count));
  });

  it("uses a conservative pointer fallback when device memory is unavailable", () => {
    const original = Object.getOwnPropertyDescriptor(window, "matchMedia");
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    });
    vi.stubGlobal("navigator", {});
    try {
      expect(limitVisits(pages, new Map())).toEqual(pages.slice(0, 3));
    } finally {
      if (original) Object.defineProperty(window, "matchMedia", original);
      else Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("exempts the active page and bounds the total size of parked tables", () => {
    vi.stubGlobal("navigator", { deviceMemory: 2 });
    const costs = new Map([
      ["0", 50000],
      ["1", 12000],
      ["2", 7000],
      ["3", 6000],
      ["4", 3000],
    ]);
    expect(limitVisits(pages, costs)).toEqual([pages[0], pages[2], pages[4]]);
  });

  it("bounds the number and collective size of fallback fields", () => {
    for (let i = 0; i <= 2000; i++) saveViewField("a", "k" + i, i);
    expect(readViewField("k0", -1)).toBe(-1);
    expect(readViewField("k1", -1)).toBe(1);
    for (let i = 0; i < 20; i++) saveViewField("a", "big" + i, "x".repeat(32000));
    expect(readViewField("big0", "gone")).toBe("gone");
    expect(readViewField("big19", "")).toHaveLength(32000);
  });

  it("keeps normal sets but drops stale snapshots after unsupported or oversized values", () => {
    const cycle: unknown[] = [];
    cycle.push(cycle);
    for (const value of [cycle, document.body, new Set(Array.from({ length: 5000 }, (_, i) => i)), "x".repeat(33000)]) {
      saveViewField("a", "filter", new Set([1, 2]));
      expect(readViewField("filter", null)).toEqual(new Set([1, 2]));
      saveViewField("a", "filter", value);
      expect(readViewField("filter", null)).toBeNull();
    }
  });

  it("prunes only abandoned forward entries in the same workspace", () => {
    const keys = ["c:1", "c:2", "c:3", "c:4", "other:3"];
    keys.forEach((key) => saveViewField(key, key, true));
    pruneForward("c", "1", "4");
    expect(keys.map((key) => readViewField(key, false))).toEqual([true, false, false, true, true]);
  });
});
