import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchCurrentPosShift,
  fetchGoldenCoastPosReadiness,
  fetchPosDraft,
  fetchPosLastSoldPrices,
  fetchSpStockMovements,
} from "./posSaleReads";

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => (body === undefined ? new Response("", { status }) : Response.json(body, { status })))
  );
afterEach(() => vi.unstubAllGlobals());

describe("reads behind the POS sale screen", () => {
  it("treats 'not configured' as an ordinary shop, and any other refusal as an error", async () => {
    answer(200, { canPost: true });
    expect(await fetchGoldenCoastPosReadiness()).toEqual({ canPost: true, isGoldenCoast: true });
    answer(409, { code: "GC_PHASE6_NOT_CONFIGURED" });
    expect(await fetchGoldenCoastPosReadiness()).toEqual({ isGoldenCoast: false });
    answer(409, { code: "OTHER", message: "Period closed" });
    await expect(fetchGoldenCoastPosReadiness()).rejects.toThrow("Period closed");
    answer(500, undefined);
    await expect(fetchGoldenCoastPosReadiness()).rejects.toThrow("Failed to check Golden Coast POS readiness");
  });

  it("reports failed stock and draft reads", async () => {
    answer(200, [{ id: 1 }]);
    expect(await fetchSpStockMovements()).toEqual([{ id: 1 }]);
    expect(await fetchPosDraft(3)).toEqual([{ id: 1 }]);
    answer(403, { message: "Not your company" });
    await expect(fetchSpStockMovements()).rejects.toThrow("Not your company");
    await expect(fetchPosDraft(3)).rejects.toThrow("Failed to load draft");
    answer(502, undefined);
    await expect(fetchSpStockMovements()).rejects.toThrow("Failed to load Supplier Partner stock");
  });

  it("goes on without last prices or a shift when those reads fail", async () => {
    answer(200, { 5: "9.50" });
    expect(await fetchPosLastSoldPrices(4)).toEqual({ 5: "9.50" });
    expect(await fetchCurrentPosShift(4)).toEqual({ 5: "9.50" });
    answer(500, undefined);
    expect(await fetchPosLastSoldPrices(4)).toEqual({});
    expect(await fetchCurrentPosShift(4)).toBeNull();
  });
});
