import { expect, it } from "vitest";
import { parseFactorySheetRows } from "../server/routes/factory/sheets/parseFactorySheetRows";

it("preserves blank headers, trims row labels and matches the header width", () => {
  expect(
    parseFactorySheetRows([
      ["Label", null, "Units"],
      [null, undefined, ""],
      [" padded ", "4.50"],
      [null, 0, " sample ", "ignored"],
      [0, "", false],
    ])
  ).toEqual({
    columns: ["", "Units"],
    rows: [
      { label: "padded", cells: [4.5, null] },
      { label: "", cells: [0, "sample"] },
      { label: "0", cells: [null, 0] },
    ],
  });
});

it("uses local calendar dates for labels and cells", () => {
  const date = new Date(2026, 0, 7, 23, 30);
  expect(
    parseFactorySheetRows([
      ["", "Date"],
      [date, date],
    ]).rows
  ).toEqual([{ label: "2026-01-07", cells: ["2026-01-07"] }]);
});
