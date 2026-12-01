import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { columnDefinition, functionDefinition, indexDefinition, triggerDefinition } from "./helpers/schemaManifest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("startup warning repairs", () => {
  it("migrations define the exchange-rate pair unique index", () => {
    // The boot-time duplicate cleanup (server/startupWarningRepair.mjs) only
    // existed so it could create this index; the index now comes from migrations.
    expect(indexDefinition("exchange_rates_company_date_pair_unique")).toBe(
      "CREATE UNIQUE INDEX exchange_rates_company_date_pair_unique ON public.exchange_rates USING btree (company_id, effective_date, from_currency, to_currency)"
    );
  });

  it("no longer loads a schema repair before the production server entrypoint", () => {
    expect(fs.existsSync(path.resolve(process.cwd(), "server/startupWarningRepair.mjs"))).toBe(false);
  });

  it("migrations define the SP supplier-link columns and trigger; the sync module keeps the reviewed repair", () => {
    // The supplier-link columns, trigger function and trigger are now created by
    // migrations only (no runtime self-heal); assert they are in the manifest.
    for (const [table, column, type] of [
      ["vouchers", "supplier_id", "integer"],
      ["voucher_entries", "supplier_id", "integer"],
      ["sp_containers", "supplier_id", "integer"],
      ["sp_containers", "goods_otw_voucher_id", "integer"],
      ["ledger_accounts", "sub_type", "text"],
    ] as const) {
      expect(columnDefinition(table, column)?.type).toBe(type);
    }
    // Wave 16 (A): trigger v2 does not rewrite posted lines: a supplier change
    // only follows a voucher that is not posted (optional = true).
    const fn = functionDefinition("sync_sp_container_supplier_to_voucher") ?? "";
    expect(fn).toContain("UPDATE voucher_entries ve");
    expect(fn).toContain("AND optional = true");
    expect(fn).toContain("AND v.optional = true");
    expect(fn).toContain("AND supplier_id IS NULL");
    expect(triggerDefinition("sp_containers", "trg_sp_container_supplier_voucher_sync")).toContain(
      "AFTER INSERT OR UPDATE OF supplier_id, goods_otw_voucher_id ON public.sp_containers FOR EACH ROW EXECUTE FUNCTION sync_sp_container_supplier_to_voucher()"
    );

    // The reviewed, audited link repair is exercised by tests/wave16-boot-repairs-hard-deletes.test.ts;
    // runtime DDL anywhere under server/ is refused by `npm run audit:runtime-ddl`.
  });

  it("reports a missing SP synchronization column in the admin schema diagnostic", async () => {
    const required = [
      ["vouchers", "supplier_id"],
      ["voucher_entries", "supplier_id"],
      ["sp_containers", "supplier_id"],
      ["sp_containers", "goods_otw_voucher_id"],
      ["ledger_accounts", "sub_type"],
    ] as const;
    await withFactoryWorld(async (world) => {
      const developer = await world.agentFor("Developer");
      const healthy = await developer.get("/api/admin/schema-check");
      expect(healthy.status, healthy.text).toBe(200);
      for (const [table, column] of required) {
        expect(healthy.body.missingColumns, `${table}.${column}`).not.toContain(`${table}.${column}`);
      }

      // Inside the rolled-back world only: hide each column and ask again.
      for (const [table, column] of required) {
        await world.q(`ALTER TABLE ${table} RENAME COLUMN ${column} TO ${column}_hidden_by_test`);
      }
      const broken = await developer.get("/api/admin/schema-check");
      expect(broken.body.ok).toBe(false);
      expect(broken.body.missingColumns).toEqual(
        expect.arrayContaining(required.map(([table, column]) => `${table}.${column}`))
      );
    });
  });
});
