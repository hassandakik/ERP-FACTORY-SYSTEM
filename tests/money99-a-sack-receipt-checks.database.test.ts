/** What must hold before a retail sack receipt is confirmed, and the accounts it posts to. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { retailStockOperations } from "@shared/schema";
import { db } from "../server/db";
import {
  lockReceiptParties,
  readDraftMetadata,
  verifyOriginalPayable,
} from "../server/services/retail/confirm-sack-intake/receiptConfirmationChecks";
import { retailSystemAccountIdsTx } from "../server/services/retail/retail-sack-custody/retailLedgerPosting";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const retail = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "retail" });

async function intake(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const supplier = await insert("suppliers", {
    company_id: w.companyId,
    code: `${w.tag}S`,
    legal_name: "Supplier",
    email: `${w.tag}@x.test`,
  });
  const metadata = {
    status: "draft",
    accountingStatus: "not_posted",
    voucherId: null,
    version: 1,
    sourceType: "external",
    supplierId: supplier,
    locationId: w.locationId,
    sackReference: "SACK-1",
    invoiceReference: "INV-1",
    invoiceDate: "2026-06-15",
    currency: "USD",
    exchangeRate: "1",
    totalCost: "100.00",
  };
  const operationId = await insert("retail_stock_operations", {
    company_id: w.companyId,
    operation_type: "sack_intake_draft",
    idempotency_key: `${w.tag}-intake`,
    created_by: w.userId,
    metadata: JSON.stringify(metadata),
  });
  const [row] = await db.select().from(retailStockOperations).where(eq(retailStockOperations.id, operationId));
  return { supplier, operationId, row };
}

type Intake = Awaited<ReturnType<typeof intake>>;

const confirming = <T>(
  w: FactoryWorld,
  { operationId }: Intake,
  adopt: number | null,
  check: (confirmation: Parameters<typeof verifyOriginalPayable>[0]) => T | Promise<T>
) =>
  db.transaction(async (tx) =>
    check({
      tx,
      companyId: w.companyId,
      operationId,
      actor: { userId: w.userId, username: w.username },
      expectedVersion: 1,
      book: false,
      adopt,
      mode: "confirm",
    })
  );

describe("confirming a sack receipt", () => {
  it("only an unconfirmed intake whose posting state agrees with its status is read", async () => {
    await retail(async (w) => {
      const draft = await intake(w);
      const read = (over: Row = {}, type = draft.row.operationType, adopt: number | null = null) =>
        confirming(w, draft, adopt, (confirmation) =>
          readDraftMetadata(
            { ...draft.row, operationType: type, metadata: { ...draft.row.metadata, ...over } },
            confirmation
          )
        );
      expect(await read()).toMatchObject({ status: "draft", totalCost: "100.00" });
      await expect(read({}, "pending_sack")).rejects.toThrow("Sack already confirmed");
      await expect(read({ version: 2 })).rejects.toThrow("Sack intake changed");
      await expect(read({}, undefined, 5)).rejects.toThrow("Only a source-bound Factory invoice");
      await expect(read({ status: "awaiting_receipt" })).rejects.toThrow("This invoice is already booked");
      await expect(read({ accountingStatus: "posted", voucherId: 5 })).rejects.toThrow(
        "Draft posting metadata is inconsistent"
      );
    });
  });

  it("an invoice already booked is only confirmed by adopting that very payable", async () => {
    await retail(async (w) => {
      const draft = await intake(w);
      const verify = (adopt: number | null) => confirming(w, draft, adopt, (c) => verifyOriginalPayable(c));
      await expect(verify(null)).resolves.toBeUndefined();
      const voucher = await voucherOf(w, []);
      await expect(verify(voucher)).rejects.toThrow("not the original engine posting");
      const marker = await postedAs(w, voucher, "retail-pending-sack", String(draft.operationId));
      await w.q("UPDATE accounting_posting_requests SET idempotency_key = $2 WHERE id = $1", [
        marker,
        `retail-pending-sack:${w.companyId}:${draft.operationId}`,
      ]);
      await expect(verify(null)).rejects.toThrow("Existing source posting found");
      await expect(verify(voucher + 1)).rejects.toThrow("not the original engine posting");
      await expect(verify(voucher)).resolves.toBeUndefined();
    });
  });

  it("needs an active supplier and location, in a USD retail company", async () => {
    await retail(async (w) => {
      const draft = await intake(w);
      const lock = () =>
        confirming(w, draft, null, (c) =>
          lockReceiptParties({ ...c, row: draft.row, meta: readDraftMetadata(draft.row, c) })
        );
      expect(await lock()).toMatchObject({ id: draft.supplier });
      await w.q("UPDATE suppliers SET active = false WHERE id = $1", [draft.supplier]);
      await expect(lock()).rejects.toThrow("Supplier and receiving location must be active");
      await w.q("UPDATE companies SET company_type = 'erp' WHERE id = $1", [w.companyId]);
      await expect(lock()).rejects.toThrow("Active USD Retail company required");
    });
  });
});

describe("retail posting accounts", () => {
  it("an account of the right type that already has the name is used, not doubled", async () => {
    await retail(async (w) => {
      const codes = ["RETAIL-INVENTORY"];
      const existing = await ledgerOf(w, `${w.tag}INV`, "Asset", { name: "Retail Inventory Asset" });
      const ids = await db.transaction((tx) => retailSystemAccountIdsTx(tx, w.companyId, codes));
      expect([...ids]).toEqual([["RETAIL-INVENTORY", existing]]);
      expect(
        await w.q("SELECT id FROM ledger_accounts WHERE company_id = $1 AND name = 'Retail Inventory Asset'", [
          w.companyId,
        ])
      ).toEqual([{ id: existing }]);
    });
  });
});
