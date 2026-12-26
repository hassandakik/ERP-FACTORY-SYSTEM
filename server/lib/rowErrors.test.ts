import { describe, expect, it } from "vitest";
import { transferRowErrors } from "../routes/import/transferRowErrors";
import { HttpError } from "./httpError";
import { listRowErrors, readEveryRow } from "./rowErrors";

const refuse = (message: string) => new HttpError(400, message);
const read = (value: number) => {
  if (value < 0) throw new HttpError(400, "quantity is negative");
  if (value > 9) throw new TypeError("bug");
  return value * 2;
};
const run = (rows: number[]) => () => readEveryRow(rows, read, HttpError, refuse, (index) => index + 2);

describe("reading every row of an import", () => {
  it("returns the rows when all are good", () => expect(run([1, 2])()).toEqual([2, 4]));
  it("reports every bad row, not only the first", () =>
    expect(run([-1, 5, -3])).toThrow("Row 2: quantity is negative; Row 4: quantity is negative"));
  it("does not hide a programming error", () => expect(run([-1, 10])).toThrow(TypeError));
  it("shortens a long list", () => {
    const text = listRowErrors(Array.from({ length: 25 }, (_, index) => `Row ${index}: bad`));
    expect(text).toContain("Row 19: bad; and 5 more row(s)");
    expect(text).not.toContain("Row 20:");
  });
});

describe("a stock transfer import", () => {
  const good = { rowNum: 2, stockItemId: 1, sourceLocationId: 1, quantity: 5 };
  it("names each bad row with its barcode and the reason", () => {
    expect(transferRowErrors([good])).toBeNull();
    expect(
      transferRowErrors([
        good,
        { ...good, rowNum: 3, barcode: "884", stockItemId: null },
        { ...good, rowNum: 7, quantity: 0 },
      ])
    ).toBe("Correct these rows and import again. Row 3 (884): the item was not found; Row 7: the quantity is missing");
  });
});
