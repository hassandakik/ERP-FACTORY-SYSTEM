import { describe, expect, it } from "vitest";
import { parseAccountValue } from "../../../../client/src/pages/factory/production-raw-stock/ProductionRawStockHelpers";

describe("raw stock offload account value", () => {
  it("reads supplier and ledger account choices and rejects anything else", () => {
    expect(parseAccountValue("")).toBeNull();
    expect(parseAccountValue("SUP:42")).toEqual({ type: "supplier", id: 42 });
    expect(parseAccountValue("17")).toEqual({ type: "ledger", id: 17 });
    expect(parseAccountValue("cash")).toBeNull();
  });
});
