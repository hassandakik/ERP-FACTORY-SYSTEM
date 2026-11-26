import { describe, expect, it } from "vitest";
import { uniqueGroundScanItems } from "../client/src/pages/factory/groundscan/utils";
import type { GroundScanItem } from "../client/src/pages/factory/groundscan/types";

const row = (id: number, reference_number: string, location_id: number | null): GroundScanItem => ({
  id,
  reference_number,
  location_id,
  article_code: "HMD12698",
  product_name: "CWR - 40KG",
  weight_kg: "40",
  status: "IN_STOCK",
  is_in_loading_order: false,
  scanned_at: "2026-11-26T06:00:00Z",
  date_bale_produced: null,
  worker_name: null,
});

describe("ground scan display", () => {
  it("counts case and whitespace variants once and keeps the located observation", () => {
    const located = row(2, "REF230811", 142);
    const other = row(3, "REF230998", 142);
    const items = uniqueGroundScanItems([row(1, " ref230811 ", null), located, other, row(4, "REF230998", 142)]);
    expect(items).toEqual([located, other]);
    expect(items.reduce((sum, item) => sum + Number(item.weight_kg), 0)).toBe(80);
  });
});
