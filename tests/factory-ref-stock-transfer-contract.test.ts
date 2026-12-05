import { describe, expect, it } from "vitest";
import { factoryTransferConfirm, factoryTransferInput, factoryTransferRef,
  MAX_FACTORY_TRANSFER_REFS, parseFactoryTransferColumn } from "../shared/factoryRefStockTransfer";

const input = { expectedCompanyId: 1, sourceLocationId: 2, destinationLocationId: 3, references: ["REF00001"] };
describe("Factory REF stock transfer input", () => {
  it("reads the first Excel column, skips its header and preserves leading zeros", () => {
    expect(parseFactoryTransferColumn("REF CODE\tProduct\r\n0000123\tA\r\nref00456\tB\r\n"))
      .toEqual(["0000123", "ref00456"]);
  });
  it("reads CSV and keeps duplicates visible to the server validator", () => {
    expect(parseFactoryTransferColumn("\uFEFFReference Number\n\"REF01\",A\nREF01,B")).toEqual(["REF01", "REF01"]);
    expect(factoryTransferRef(" ref01 ")).toBe("REF01");
  });
  it("accepts only locations, REF codes and notes, never client prices or quantities", () => {
    expect(factoryTransferInput.safeParse(input).success).toBe(true);
    expect(factoryTransferInput.safeParse({ ...input, cost: 10 }).success).toBe(false);
    expect(factoryTransferInput.safeParse({ ...input, references: [] }).success).toBe(false);
    expect(factoryTransferInput.safeParse({ ...input, references: Array(MAX_FACTORY_TRANSFER_REFS + 1).fill("REF") }).success).toBe(false);
  });
  it("requires a valid retry identity for posting", () => {
    expect(factoryTransferConfirm.safeParse(input).success).toBe(false);
    expect(factoryTransferConfirm.safeParse({ ...input, requestId: "123" }).success).toBe(false);
    expect(factoryTransferConfirm.safeParse({ ...input, requestId: "4d7d2acf-4975-4eb3-a71b-156a29cf39ea" }).success).toBe(true);
  });
});
