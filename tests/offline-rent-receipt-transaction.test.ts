import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { runWithPinnedDbClient } from "../server/lib/pinnedDbClient";
import * as schema from "@shared/schema";
import { BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { db, pool } from "../server/db";
import { hashEvidence } from "../server/edge/edgeSyncStageProtocol.mjs";
import { browserRentalReceiptHandler } from "../server/offline/browserSync/browserRentalReceiptApply";
import { loadBrowserRentalReceiptFingerprint } from "../server/offline/browserSync/browserRentalReceiptSnapshot";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";

it("keeps verified offline rent and voucher rows inside the caller's rollback boundary", async () => {
  const client = await pool.connect();
  const tag = "T" + randomUUID().slice(0, 8);
  try {
    await client.query("BEGIN");
    const companyId = (
      await client.query<{ id: number }>(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1,'Test rent','properties','USD') RETURNING id",
        [tag]
      )
    ).rows[0].id;
    const actorUserId = (
      await client.query<{ id: string }>(
        "INSERT INTO users(username,password) VALUES($1,'disabled-test-fixture') RETURNING id",
        [tag]
      )
    ).rows[0].id;
    await client.query("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Developer')", [
      actorUserId,
      companyId,
    ]);
    const cashAccountId = (
      await client.query<{ id: number }>(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,active) VALUES($1,'PROP-RENT-CASH','Test cash','Cash',true) RETURNING id",
        [companyId]
      )
    ).rows[0].id;
    const unitId = (
      await client.query<{ id: number }>(
        "INSERT INTO property_units(company_id,module,unit_type,unit_number,location_group,active) VALUES($1,'PROPERTIES','WAREHOUSE','T1','Test',true) RETURNING id",
        [companyId]
      )
    ).rows[0].id;
    const handle = db;
    const paymentDate = await runWithPinnedDbClient(client, () => companyBusinessDate(companyId, handle));
    const contractId = (
      await client.query<{ id: number }>(
        "INSERT INTO property_contracts(company_id,module,unit_id,tenant_name,rental_amount,start_date,status,currency) VALUES($1,'PROPERTIES',$2,'Test tenant',250,$3,'ACTIVE','USD') RETURNING id",
        [companyId, unitId, paymentDate]
      )
    ).rows[0].id;
    const contractFingerprint = await runWithPinnedDbClient(client, async () => {
      const [unit] = await handle.select().from(schema.propertyUnits).where(eq(schema.propertyUnits.id, unitId));
      const [contract] = await handle
        .select()
        .from(schema.propertyContracts)
        .where(eq(schema.propertyContracts.id, contractId));
      return loadBrowserRentalReceiptFingerprint(handle, companyId, contract, unit, true);
    });
    expect(contractFingerprint).toBeTruthy();
    const operationId = randomUUID();
    const receipt = {
      companyId,
      contractId,
      unitId,
      cashAccountId,
      paymentDate,
      currency: "USD",
      amount: "100.00",
      notes: "",
      contractFingerprint,
      clientRequestId: operationId,
    };
    const payload = {
      kind: BROWSER_RENT_RECEIPT_KIND,
      actorUserId,
      actorUsername: tag,
      businessDate: paymentDate,
      companyId,
      localRef: 1,
      receipt,
      requestId: operationId,
    };
    const event = {
      sequence: "1",
      operationId,
      companyId,
      actorUserId,
      kind: payload.kind,
      localRef: 1,
      payload,
      payloadSha256: hashEvidence(payload),
    };
    await browserRentalReceiptHandler.authorize(client, event);
    const result = await browserRentalReceiptHandler.apply(client, event);
    expect(await browserRentalReceiptHandler.verify(client, event, result)).toBe(true);
    await client.query("ROLLBACK");
    expect((await client.query("SELECT 1 FROM property_payments WHERE company_id=$1", [companyId])).rows).toEqual([]);
    expect((await client.query("SELECT 1 FROM vouchers WHERE company_id=$1", [companyId])).rows).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
