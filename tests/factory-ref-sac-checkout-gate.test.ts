import { describe, expect, it } from "vitest";
import { RefSacCheckoutGate } from "../client/src/pages/factory/factorypos/refSacCheckoutGate";

describe("REF SAC scanner/checkout ordering", () => {
  it("blocks checkout until all distinct barcode requests have finished", () => {
    const gate = new RefSacCheckoutGate();
    const scope = gate.activate();
    expect(gate.beginScan("REFSAC-1")).toBe(scope);
    expect(gate.beginScan("REFSAC-1")).toBeNull();
    expect(gate.beginScan("REFSAC-2")).toBe(scope);
    expect(gate.beginCheckout()).toBe(false);
    gate.finishScan(scope, "REFSAC-1");
    expect(gate.beginCheckout()).toBe(false);
    gate.finishScan(scope, "REFSAC-2");
    expect(gate.beginCheckout()).toBe(true);
    expect(gate.beginScan("REFSAC-3")).toBeNull();
    expect(gate.beginCheckout()).toBe(false);
    gate.finishCheckout();
    expect(gate.beginScan("REFSAC-3")).toBe(scope);
  });

  it("discards late requests after a location/company switch, including switching back", () => {
    const gate = new RefSacCheckoutGate();
    const first = gate.activate();
    expect(gate.beginScan("REFSAC-1")).toBe(first);
    gate.deactivate(first);
    const second = gate.activate();
    gate.deactivate(second);
    const third = gate.activate();
    expect(gate.beginScan("REFSAC-1")).toBe(third);
    expect(gate.accepts(first)).toBe(false);
    gate.finishScan(first, "REFSAC-1");
    expect(gate.pending).toBe(true);
    expect(gate.accepts(third)).toBe(true);
    gate.finishScan(third, "REFSAC-1");
    expect(gate.pending).toBe(false);
  });

  it("keeps checkout locked across a scope switch until the save settles", () => {
    const gate = new RefSacCheckoutGate();
    const first = gate.activate();
    expect(gate.beginCheckout()).toBe(true);
    gate.deactivate(first);
    const second = gate.activate();
    expect(gate.beginScan("REFSAC-1")).toBeNull();
    gate.finishCheckout();
    expect(gate.beginScan("REFSAC-1")).toBe(second);
  });
});
