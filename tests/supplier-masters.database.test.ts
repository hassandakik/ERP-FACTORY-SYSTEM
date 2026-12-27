/**
 * Audit item 4.4: the one supplier master over the ERP and Factory forks
 * (migration 0072, docs/engineering/single-masters.md), on real PostgreSQL.
 *
 *   - every fork row has exactly one master carrying the same identity fields
 *     (no data lost), whether it was written before the migration (backfill)
 *     or after it (sync triggers);
 *   - fork updates, soft deletes and hard deletes reach the master;
 *   - voucher-entry supplier lookups moved onto the master give the same
 *     names and codes as the old per-fork joins.
 */
import { readFileSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { getVoucherEntriesByVoucher } from "../server/storage/accounting/voucherRecords";
import { loadVoucherDetailEntries } from "../server/services/global-transaction/globalTransactionDetailQueries";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "suppmaster";
let ctx: TestContext;
let erpSupplierId: number;
let factorySupplierId: number;
let voucherId: number;

/** Fork rows whose master is missing or differs in any shared identity field. */
async function forkMasterMismatches(companyId: number) {
  const result = await pool.query(
    `SELECT 'erp' AS fork, s.id FROM suppliers s
       LEFT JOIN supplier_masters m ON m.erp_supplier_id = s.id
      WHERE s.company_id = $1
        AND (m.id IS NULL OR m.source_kind <> 'erp' OR m.company_id <> s.company_id
             OR m.code IS DISTINCT FROM s.code OR m.display_name <> s.legal_name
             OR m.phone IS DISTINCT FROM s.phone OR m.email IS DISTINCT FROM s.email
             OR m.address IS DISTINCT FROM s.address
             OR m.opening_balance <> COALESCE(s.opening_balance, 0)
             OR m.is_active <> s.active OR m.deleted_at IS DISTINCT FROM s.deleted_at)
     UNION ALL
     SELECT 'factory', f.id FROM factory_suppliers f
       LEFT JOIN supplier_masters m ON m.factory_supplier_id = f.id
      WHERE f.company_id = $1
        AND (m.id IS NULL OR m.source_kind <> 'factory' OR m.company_id <> f.company_id
             OR m.display_name <> f.name OR m.phone IS DISTINCT FROM f.phone
             OR m.email IS DISTINCT FROM f.email OR m.address IS DISTINCT FROM f.address
             OR m.opening_balance <> f.opening_balance OR m.is_active <> f.is_active)`,
    [companyId]
  );
  return result.rows;
}

async function masterCount(companyId: number): Promise<number> {
  const result = await pool.query(`SELECT count(*)::int AS n FROM supplier_masters WHERE company_id = $1`, [companyId]);
  return result.rows[0].n;
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  const erp = await pool.query<{ id: number }>(
    `INSERT INTO suppliers (company_id, code, legal_name, email, phone, opening_balance)
     VALUES ($1, $2, $3, '', '555-1', '12.50') RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-S1`, `${TEST_PREFIX} ERP Supplier`]
  );
  erpSupplierId = erp.rows[0].id;
  const factory = await pool.query<{ id: number }>(
    `INSERT INTO factory_suppliers (company_id, name, address, opening_balance)
     VALUES ($1, $2, 'Dock 4', '7.25') RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX} Factory Supplier`]
  );
  factorySupplierId = factory.rows[0].id;
}, 120000);

afterAll(async () => {
  if (voucherId) {
    await pool.query(`DELETE FROM voucher_entries WHERE voucher_id = $1`, [voucherId]);
    await pool.query(`DELETE FROM vouchers WHERE id = $1`, [voucherId]);
  }
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("supplier master sync", () => {
  it("creates one master per new fork row with the same identity fields", async () => {
    expect(await masterCount(ctx.companyId)).toBe(2);
    expect(await forkMasterMismatches(ctx.companyId)).toEqual([]);
    const masters = await pool.query(
      `SELECT source_kind, display_name, code FROM supplier_masters WHERE company_id = $1 ORDER BY source_kind`,
      [ctx.companyId]
    );
    expect(masters.rows).toEqual([
      { source_kind: "erp", display_name: `${TEST_PREFIX} ERP Supplier`, code: `${TEST_PREFIX}-S1` },
      { source_kind: "factory", display_name: `${TEST_PREFIX} Factory Supplier`, code: null },
    ]);
  });

  it("follows fork updates and soft deletes", async () => {
    await pool.query(`UPDATE suppliers SET legal_name = $2, deleted_at = now(), active = false WHERE id = $1`, [
      erpSupplierId,
      `${TEST_PREFIX} ERP Renamed`,
    ]);
    await pool.query(`UPDATE factory_suppliers SET name = $2, is_active = false WHERE id = $1`, [
      factorySupplierId,
      `${TEST_PREFIX} Factory Renamed`,
    ]);
    expect(await forkMasterMismatches(ctx.companyId)).toEqual([]);
    await pool.query(`UPDATE suppliers SET deleted_at = NULL, active = true WHERE id = $1`, [erpSupplierId]);
    await pool.query(`UPDATE factory_suppliers SET is_active = true WHERE id = $1`, [factorySupplierId]);
    expect(await forkMasterMismatches(ctx.companyId)).toEqual([]);
  });

  it("the migration backfill restores masters of rows written before it, without duplicates", async () => {
    await pool.query(`DELETE FROM supplier_masters WHERE company_id = $1`, [ctx.companyId]);
    expect((await forkMasterMismatches(ctx.companyId)).length).toBe(2);
    const migration = readFileSync(
      path.resolve(import.meta.dirname, "../migrations/0072_supplier_masters.sql"),
      "utf8"
    );
    await pool.query(migration);
    await pool.query(migration);
    expect(await masterCount(ctx.companyId)).toBe(2);
    expect(await forkMasterMismatches(ctx.companyId)).toEqual([]);
  });

  it("removes the master when its fork row is deleted", async () => {
    const extra = await pool.query<{ id: number }>(
      `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, $2) RETURNING id`,
      [ctx.companyId, `${TEST_PREFIX} Short-lived`]
    );
    expect(await masterCount(ctx.companyId)).toBe(3);
    await pool.query(`DELETE FROM factory_suppliers WHERE id = $1`, [extra.rows[0].id]);
    expect(await masterCount(ctx.companyId)).toBe(2);
  });
});

describe("voucher-entry supplier lookups through the master", () => {
  beforeAll(async () => {
    const voucher = await pool.query<{ id: number }>(
      `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, description, total_amount, currency)
       VALUES ($1, 'Journal', $2, '2026-11-01', 'supplier master lookup', '40', 'USD') RETURNING id`,
      [ctx.companyId, `${TEST_PREFIX}-JV1`]
    );
    voucherId = voucher.rows[0].id;
    await pool.query(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, supplier_id, factory_supplier_id, debit_amount, credit_amount, narration)
       VALUES ($1, NULL, $2, NULL, '40', '0', 'erp side'),
              ($1, NULL, NULL, $3, '0', '40', 'factory side')`,
      [voucherId, erpSupplierId, factorySupplierId]
    );
  });

  async function forkJoinNames() {
    const result = await pool.query(
      `SELECT ve.id, s.legal_name AS supplier_name, s.code AS supplier_code, fs.name AS factory_supplier_name
         FROM voucher_entries ve
         LEFT JOIN suppliers s ON s.id = ve.supplier_id
         LEFT JOIN factory_suppliers fs ON fs.id = ve.factory_supplier_id
        WHERE ve.voucher_id = $1 ORDER BY ve.id`,
      [voucherId]
    );
    return result.rows.map((row) => ({
      id: row.id,
      supplierName: row.supplier_name,
      supplierCode: row.supplier_code,
      factorySupplierName: row.factory_supplier_name,
    }));
  }

  it("getVoucherEntriesByVoucher matches the per-fork joins", async () => {
    const expected = await forkJoinNames();
    const entries = (await getVoucherEntriesByVoucher(voucherId)).sort((a, b) => a.id - b.id);
    expect(
      entries.map((e) => ({
        id: e.id,
        supplierName: e.supplierName,
        supplierCode: e.supplierCode,
        factorySupplierName: e.factorySupplierName,
      }))
    ).toEqual(expected);
    expect(entries.map((e) => e.accountName)).toEqual([`${TEST_PREFIX} ERP Renamed`, `${TEST_PREFIX} Factory Renamed`]);
    expect(entries.map((e) => e.accountCode)).toEqual([`${TEST_PREFIX}-S1`, "-"]);
  });

  it("the global voucher detail entries match the per-fork joins", async () => {
    const expected = await forkJoinNames();
    const entries = await loadVoucherDetailEntries(voucherId);
    expect(
      entries.map((e) => ({ id: e.id, supplierName: e.supplierName, factorySupplierName: e.factorySupplierName }))
    ).toEqual(expected.map(({ id, supplierName, factorySupplierName }) => ({ id, supplierName, factorySupplierName })));
    expect(entries.map((e) => e.accountName)).toEqual([`${TEST_PREFIX} ERP Renamed`, `${TEST_PREFIX} Factory Renamed`]);
  });
});
