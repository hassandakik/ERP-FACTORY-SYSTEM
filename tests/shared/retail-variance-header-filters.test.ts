import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  readFinalizedVarianceRows,
  varianceFields,
  varianceKinds,
  varianceValues,
} from "../../client/src/pages/retail/retailVarianceColumnModel";
import { defined } from "@shared/defined";

const session = { id: 77, locationId: 4, status: "finalized", lineCount: 3 };
const base = {
  expectedQuantity: 10,
  countedQuantity: 8,
  varianceQuantity: -2,
  movementDuringCount: -1,
  movementDelta: -1,
  barcode: "0008",
};
const source = [
  { ...base, id: 1, productName: "Actual archive label", cost: 555, sellingPrice: 999 },
  {
    ...base,
    id: 2,
    name: "Legacy name",
    countedQuantity: null,
    varianceQuantity: null,
    movementDuringCount: null,
    movementDelta: null,
  },
  {
    ...base,
    id: 3,
    productName: "Zero variance",
    countedQuantity: 10,
    varianceQuantity: 0,
    movementDuringCount: 0,
    movementDelta: 0,
  },
];
const contract = createColumnHeaderContract(varianceFields, varianceKinds);

describe("Finalized Retail variance filters", () => {
  it("projects only the report fields already displayed, using the actual server product name", () => {
    const rows = defined(readFinalizedVarianceRows({ session, lines: source }, session), "rows");
    expect(rows.map((row) => row.name)).toEqual(["Actual archive label", "Legacy name", "Zero variance"]);
    expect(rows[0]).not.toHaveProperty("cost");
    expect(rows[0]).not.toHaveProperty("sellingPrice");
    expect(rows[0].barcode).toBe("0008");
    expect(contract.parse('{"filters":{},"conditions":{"cost":{"operator":"equals","value":"5"}}}')).toBeNull();
  });

  it("keeps blank, zero and negative values distinct and leaves movement quantities unchanged", () => {
    const rows = defined(readFinalizedVarianceRows({ session, lines: source }, session), "rows");
    const blanks = defined(
      contract.parse('{"filters":{"countedQuantity":{"mode":"include","values":[null]}}}'),
      "blanks"
    );
    const negative = defined(
      contract.parse('{"filters":{},"conditions":{"movementDuringCount":{"operator":"lte","value":"-1"}}}'),
      "negative"
    );
    expect(applyLoadedColumnHeaders(rows, blanks, varianceValues, varianceKinds).map((row) => row.id)).toEqual([2]);
    expect(applyLoadedColumnHeaders(rows, negative, varianceValues, varianceKinds).map((row) => row.id)).toEqual([1]);
    expect(loadedColumnFacet(rows, negative, varianceValues, "movementDuringCount", varianceKinds)).toEqual([
      "-1",
      "0",
      null,
    ]);
    expect(rows.map((row) => row.movementDelta)).toEqual([-1, null, 0]);
  });

  it("rejects a truncated, different, nonfinalized or duplicate session result", () => {
    expect(readFinalizedVarianceRows({ session, lines: source.slice(0, 2) }, session)).toBeNull();
    expect(readFinalizedVarianceRows({ session: { ...session, id: 78 }, lines: source }, session)).toBeNull();
    expect(readFinalizedVarianceRows({ session: { ...session, status: "review" }, lines: source }, session)).toBeNull();
    expect(readFinalizedVarianceRows({ session, lines: [source[0], source[0], source[2]] }, session)).toBeNull();
  });
});
