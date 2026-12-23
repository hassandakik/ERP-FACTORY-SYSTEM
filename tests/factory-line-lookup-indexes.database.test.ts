/** Migration 0108: the lines of a transfer, a stock item's transfers and a draft's lines are indexed. */
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { draftPosSaleItems, factoryBales, factoryDaybookEntries, stockTransferItems } from "@shared/schema";
import { pool } from "../server/db";
import { manifestEntry } from "./helpers/schemaManifest";

const INDEXES = {
  stock_transfer_items_transfer_idx: stockTransferItems,
  stock_transfer_items_stock_item_idx: stockTransferItems,
  draft_pos_sale_items_draft_idx: draftPosSaleItems,
  factory_bales_company_production_date_idx: factoryBales,
  factory_bales_company_newest_idx: factoryBales,
  idx_factory_bales_company_other_ref_numeric: factoryBales,
  factory_daybook_stock_entry_bales_idx: factoryDaybookEntries,
};

describe("0108 lookup indexes", () => {
  it.each(Object.entries(INDEXES))("%s is declared, in the manifest and valid in the database", async (name, table) => {
    expect(getTableConfig(table).indexes.map((index) => index.config.name)).toContain(name);
    expect(manifestEntry("index", `public.${name}`)).toBeTruthy();
    const { rows } = await pool.query("SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass($1)", [
      `public.${name}`,
    ]);
    expect(rows).toEqual([{ indisvalid: true }]);
  });
});
