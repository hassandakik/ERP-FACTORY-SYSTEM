import { readFileSync } from "node:fs";
import { expect } from "vitest";
import type { FactoryWorld } from "./rolledBackFactoryApp";
import { defined } from "@shared/defined";

/** Exercise the actual migration against the frozen barcode and signed Factory
 * posting from the dispatch fixture. The whole world is rolled back. */
export async function checkFactorySackProfitLabels(
  w: FactoryWorld,
  retailCompany: number,
  receiptId: number,
  reservationId: number,
  claimId: number
) {
  const migration = readFileSync(
    new URL("../../migrations/0035_retail_sack_profitability_labels.sql", import.meta.url),
    "utf8"
  );
  const ids = [reservationId, receiptId];
  const labels = { baleType: "Mixed Rags", articleCode: "ART-A" };
  const metadata = () =>
    w.q<{ id: number; metadata: Record<string, unknown>; version: string }>(
      "SELECT id,metadata,ctid::text AS version FROM retail_stock_operations WHERE company_id=$1 AND id=ANY($2::int[]) ORDER BY id",
      [retailCompany, ids]
    );
  const signedFactory = () =>
    w.q("SELECT to_jsonb(b) AS bale FROM factory_dispatch_trip_financial_bales b WHERE b.company_id=$1 ORDER BY id", [
      w.companyId,
    ]);
  const journals = () =>
    w.q(
      `SELECT to_jsonb(v) AS voucher,to_jsonb(e) AS entry FROM vouchers v LEFT JOIN voucher_entries e
       ON e.company_id=v.company_id AND e.voucher_id=v.id WHERE v.company_id=ANY($1::int[]) ORDER BY v.id,e.id`,
      [[w.companyId, retailCompany]]
    );
  const originals = await metadata();
  expect(originals).toHaveLength(2);
  for (const row of originals) expect(row.metadata).toMatchObject(labels);
  const accountingBefore = await journals();
  const signedBefore = await signedFactory();
  expect(accountingBefore.length).toBeGreaterThan(0);
  expect(signedBefore.length).toBeGreaterThan(0);
  await w.q(
    "UPDATE retail_stock_operations SET metadata=metadata-'baleType'-'articleCode' WHERE company_id=$1 AND id=ANY($2::int[])",
    [retailCompany, ids]
  );
  const old = await metadata();
  // Even a real reciprocal pair must still match the signed physical scan.
  const [claim] = await w.q<{ metadata: Record<string, unknown> }>(
    "SELECT metadata FROM retail_stock_operations WHERE company_id=$1 AND id=$2",
    [w.companyId, claimId]
  );
  const writeMetadata = (companyId: number, operationId: number, value: Record<string, unknown>) =>
    w.q("UPDATE retail_stock_operations SET metadata=$3::jsonb WHERE company_id=$1 AND id=$2", [
      companyId,
      operationId,
      JSON.stringify(value),
    ]);
  for (const field of ["sourceScanId", "orderId", "dispatchId", "baleReference"]) {
    await writeMetadata(w.companyId, claimId, {
      ...claim.metadata,
      [field]: "mismatched",
    });
    await w.q(migration);
    expect(await metadata()).toEqual(old);
  }
  await writeMetadata(w.companyId, claimId, claim.metadata);
  const oldReceipt = defined(
    old.find((row) => row.id === receiptId),
    "old entry with id === receiptId"
  );
  for (const field of ["orderId", "dispatchId", "sackReference"]) {
    const mismatch = { ...oldReceipt.metadata, [field]: "mismatched" };
    await writeMetadata(retailCompany, receiptId, mismatch);
    await w.q(migration);
    expect((await metadata()).find((row) => row.id === receiptId)?.metadata).toEqual(mismatch);
  }
  await writeMetadata(retailCompany, receiptId, oldReceipt.metadata);
  await w.q(migration);
  const repaired = await metadata();
  expect(repaired.map((r) => r.metadata)).toEqual(originals.map((r) => r.metadata));
  await w.q(migration);
  expect(await metadata()).toEqual(repaired);
  expect(await journals()).toEqual(accountingBefore);
  expect(await signedFactory()).toEqual(signedBefore);
}
