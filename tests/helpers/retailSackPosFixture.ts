import { expect } from "vitest";
import { type FactoryWorld } from "./rolledBackFactoryApp";
import { db } from "../../server/db";
import { companyBusinessDate } from "../../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft } from "../../server/services/retail/retailSackIntakeDraft";
import { changeSackContents } from "../../server/services/retail/changeSackContents";
import { confirmSackIntake } from "../../server/services/retail/confirmSackIntake";
import { previewSackSubmission } from "../../server/services/retail/planSackSubmission";
import { submitPendingSack } from "../../server/services/retail/submitPendingSack";
import {
  offloadSubmittedSacks,
  readOffloadSource,
} from "../../server/services/retail/offloadSubmittedSack";
import { readSackLocationInventory } from "../../server/services/retail/readSackLocationInventory";

export async function retailSackPosFixture(w: FactoryWorld) {
  await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [
    w.companyId,
  ]);
  const supplierId = await w.one(
    "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
    [w.companyId, w.tag + "SUP"],
  );
  const mainId = await w.one(
    "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Main') RETURNING id",
    [w.companyId, w.tag + "MAIN"],
  );
  await w.q(
    "INSERT INTO user_locations(user_id,company_id,location_id) VALUES($1,$2,$3),($1,$2,$4) ON CONFLICT DO NOTHING",
    [w.userId, w.companyId, w.locationId, mainId],
  );
  expect(
    (
      await w.agent
        .post("/api/auth/set-company")
        .send({ companyId: w.companyId })
    ).status,
  ).toBe(200);
  const actor = { userId: w.userId, username: w.username };
  const date = await db.transaction((tx) =>
    companyBusinessDate(w.companyId, tx),
  );
  const make = async (
    suffix: string,
    cost: string,
    quantity: number,
    name = "Shirt",
  ) => {
    const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
      sourceType: "external",
      idempotencyKey: w.tag + "-sack-" + suffix,
      supplierId,
      locationId: w.locationId,
      sackReference: w.tag + "-B-" + suffix,
      invoiceReference: w.tag + "-INV-" + suffix,
      invoiceDate: date,
      currency: "USD",
      totalCost: cost,
      exchangeRate: "1",
    });
    await changeSackContents(w.companyId, draft.operationId, w.userId, {
      kind: "append",
      source: "manual",
      expectedVersion: 0,
      requestId: w.tag + "-items-" + suffix,
      lines: [
        {
          name,
          quantity,
          category: "Clothing",
          brand: "Other / No Brand",
          size: "One Size",
          color: "Default",
          sellingPrice: 5,
          sku: "",
          barcode: "",
          imageUrls: [],
        },
      ],
    });
    await confirmSackIntake(w.companyId, draft.operationId, actor, {
      expectedVersion: 1,
      confirmNewPayable: true,
    });
    const review = await previewSackSubmission(w.companyId, draft.operationId);
    const saved = await submitPendingSack(
      w.companyId,
      draft.operationId,
      review.version,
      actor,
      review.fingerprint,
    );
    return {
      id: draft.operationId,
      ...readOffloadSource(draft.operationId, saved),
    };
  };
  const offload = (sacks: Array<{ id: number; version: number }>) =>
    offloadSubmittedSacks(
      w.companyId,
      {
        companyId: w.companyId,
        idempotencyKey: w.tag + "-offload-" + sacks.map((s) => s.id).join("-"),
        toLocationId: mainId,
        sacks: sacks.map((s) => ({
          sackId: s.id,
          expectedVersion: s.version,
          mode: "all",
        })),
      },
      actor,
    );
  const saleBody = (
    key: string,
    variantId: number,
    quantity: number,
    locationId = mainId,
  ) => ({
    idempotencyKey: w.tag + "-" + key,
    locationId,
    items: [{ variantId, quantity }],
    payments: [{ method: "cash", amount: quantity * 5 }],
  });
  const sell = (
    key: string,
    variantId: number,
    quantity: number,
    locationId = mainId,
  ) =>
    w.agent
      .post("/api/pos/retail/sales")
      .send(saleBody(key, variantId, quantity, locationId));
  const refund = (
    saleId: number,
    saleItemId: number,
    quantity: number,
    restock: boolean,
    key: string,
  ) =>
    w.agent.post(`/api/pos/retail/sales/${saleId}/returns`).send({
      locationId: mainId,
      idempotencyKey: w.tag + "-" + key,
      items: [{ saleItemId, quantity, restock }],
      refundDestination: "original",
    });
  const balance = async (code: string) =>
    Number(
      (
        await w.q(
          "SELECT COALESCE(sum(e.debit_amount-e.credit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE v.company_id=$1 AND a.code=$2 AND v.deleted_at IS NULL AND NOT v.optional",
          [w.companyId, code],
        )
      )[0].total,
    );
  const supplierBalance = async () =>
    Number(
      (
        await w.q(
          "SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT v.optional",
          [w.companyId, supplierId],
        )
      )[0].total,
    );
  const inventory = (sackId: number) =>
    readSackLocationInventory(w.companyId, {
      sackId: String(sackId),
      status: "all",
    });
  return {
    make,
    offload,
    sell,
    refund,
    balance,
    supplierBalance,
    inventory,
    mainId,
    actor,
  };
}
