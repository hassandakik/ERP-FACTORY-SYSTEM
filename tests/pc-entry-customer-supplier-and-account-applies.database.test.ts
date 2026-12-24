/**
 * Customers, suppliers and ledger accounts made or edited on an offline PC,
 * applied in the cloud: repeats, merges into an existing record, refusals by
 * the live services, and the read-back that decides whether a receipt counts.
 */
import { describe, expect, it } from "vitest";

import { phase9CustomerCreateApplyHandler } from "../server/edge/customerCreateApply";
import {
  PHASE9_CUSTOMER_DUPLICATE_CONFLICT,
  phase9CustomerCreateEnvelope,
  type Phase9CustomerCreateFields,
} from "../server/edge/customerCreateEnvelope.mjs";
import { phase9CustomerUpdateApplyHandler } from "../server/edge/customerUpdateApply";
import { phase9CustomerUpdateEnvelope } from "../server/edge/customerUpdateEnvelope.mjs";
import { phase9LedgerAccountApplyHandler } from "../server/edge/ledgerAccountApply";
import { phase9LedgerAccountEditApplyHandler } from "../server/edge/ledgerAccountEditApply";
import {
  PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT,
  PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT,
  phase9LedgerAccountCreateEnvelope,
  phase9LedgerAccountUpdateEnvelope,
  type Phase9LedgerAccountChanges,
  type Phase9LedgerAccountFields,
} from "../server/edge/ledgerAccountEnvelope.mjs";
import { phase9SupplierCreateApplyHandler, phase9SupplierUpdateApplyHandler } from "../server/edge/supplierApply";
import {
  PHASE9_SUPPLIER_DUPLICATE_CONFLICT,
  phase9SupplierCreateEnvelope,
  phase9SupplierUpdateEnvelope,
  type Phase9SupplierFields,
  type Phase9SupplierUpdateEvidence,
} from "../server/edge/supplierEnvelope.mjs";
import { rowInserter } from "./helpers/insertRow";
import { expectHeld, PC_ID, PC_SITE, pcActor, pcEvent } from "./helpers/pcEvents";
import { MISSING_ID } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const base = { overrideConflicts: [], siteId: PC_SITE };

const customer = (over: Partial<Phase9CustomerCreateFields> = {}): Phase9CustomerCreateFields => ({
  legalName: "Offline Customer",
  phone: "+243 812 345 678",
  openingBalance: "0",
  openingBalanceSide: "Dr",
  active: true,
  statementNote: null,
  paymentTermsDays: null,
  ledgerAccountId: null,
  ...over,
});

function customerEvent(w: FactoryWorld, over: Partial<Phase9CustomerCreateFields>, localLedger: number | null = null) {
  return pcEvent(
    w,
    phase9CustomerCreateEnvelope({
      ...pcActor(w),
      localCustomerId: PC_ID + 5,
      localLedgerAccountId: localLedger,
      customer: customer(over),
    })
  );
}

const supplier = (over: Partial<Phase9SupplierFields> = {}): Phase9SupplierFields => ({
  legalName: "Offline Supplier",
  code: null,
  email: null,
  phone: null,
  address: null,
  taxId: null,
  paymentTerms: null,
  openingBalance: "0",
  active: true,
  ...over,
});

const supplierEvent = (w: FactoryWorld, over: Partial<Phase9SupplierFields>) =>
  pcEvent(w, phase9SupplierCreateEnvelope({ ...pcActor(w), localSupplierId: PC_ID + 6, supplier: supplier(over) }));

const supplierEdit = (w: FactoryWorld, supplierId: number, changes: Phase9SupplierUpdateEvidence["changes"]) =>
  pcEvent(w, phase9SupplierUpdateEnvelope({ ...pcActor(w), supplierId, changes }));

const account = (over: Partial<Phase9LedgerAccountFields> = {}): Phase9LedgerAccountFields => ({
  name: "Offline Freight",
  code: "OFF-1",
  accountType: "Expense",
  subType: null,
  parentId: null,
  openingBalance: "0",
  openingBalanceSide: null,
  ...over,
});

const accountEvent = (w: FactoryWorld, over: Partial<Phase9LedgerAccountFields>) =>
  pcEvent(
    w,
    phase9LedgerAccountCreateEnvelope({ ...pcActor(w), localLedgerAccountId: PC_ID + 7, account: account(over) })
  );

const accountEdit = (w: FactoryWorld, ledgerAccountId: number, changes: Phase9LedgerAccountChanges) =>
  pcEvent(w, phase9LedgerAccountUpdateEnvelope({ ...pcActor(w), ledgerAccountId, changes }));

describe("customers from an offline PC", () => {
  const handler = phase9CustomerCreateApplyHandler;

  it("creates a customer on the ledger the PC named, once, and reads it back", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const ledger = await insert("ledger_accounts", {
        company_id: w.companyId,
        code: `${w.tag}R`,
        name: "Shop debt",
        account_type: "Asset",
      });
      await expectHeld(
        handler.apply(w.client, customerEvent(w, {}), { overrideConflicts: [] }),
        "PHASE9_PC_RECORD_SITE_MISSING"
      );
      const event = customerEvent(w, { ledgerAccountId: ledger, openingBalance: "25.50" });
      const applied = await handler.apply(w.client, event, base);
      expect(applied).toMatchObject({ outcome: "cloud-applied", businessDate: DAY });
      const [row] = await w.q("SELECT legal_name, opening_balance::text FROM customers WHERE id = $1", [
        applied.cloudRef,
      ]);
      expect(row).toEqual({ legal_name: "Offline Customer", opening_balance: "25.50" });
      expect(await handler.verify(w.client, event, applied)).toBe(true);
      expect(await handler.verify(w.client, event, { ...applied, cloudRef: applied.cloudRef + 1 })).toBe(false);

      const again = await handler.apply(w.client, event, base);
      expect(again).toEqual({ outcome: "already-present", cloudRef: applied.cloudRef, businessDate: DAY });
      expect(await handler.verify(w.client, event, again)).toBe(true);
    });
  });

  it("refuses a ledger the cloud does not have and holds a customer known by phone only", async () => {
    await withFactoryWorld(async (w) => {
      await expectHeld(
        handler.apply(w.client, customerEvent(w, { ledgerAccountId: 999_999_999 }), base),
        "PHASE9_CUSTOMER_CREATE_REFUSED",
        { message: "Linked ledger account must belong to the customer company" }
      );
      const insert = rowInserter(w.one);
      const known = await insert("customers", {
        company_id: w.companyId,
        code: "K1",
        legal_name: " offline customer ",
      });
      await expectHeld(handler.apply(w.client, customerEvent(w, {}), base), PHASE9_CUSTOMER_DUPLICATE_CONFLICT, {
        legalName: "Offline Customer",
        candidates: [{ customerId: known, code: "K1", legalName: " offline customer ", phone: null }],
      });
    });
  });

  it("merges into an existing customer only when its ledger can take the PC's one", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const target = await insert("customers", { company_id: w.companyId, code: "K2", legal_name: "Existing" });
      const merge = { ...base, overrideConflicts: [PHASE9_CUSTOMER_DUPLICATE_CONFLICT], mergeInto: target };
      const event = customerEvent(w, {}, PC_ID + 9);
      await expectHeld(handler.apply(w.client, event, merge), "PHASE9_CUSTOMER_LEDGER_NOT_OPENED", {
        mergeInto: target,
        localLedgerAccountId: PC_ID + 9,
      });
      const ledger = await insert("ledger_accounts", {
        company_id: w.companyId,
        code: `${w.tag}D`,
        name: "Existing debt",
        account_type: "Asset",
      });
      await w.q("UPDATE customers SET ledger_account_id = $1 WHERE id = $2", [ledger, target]);
      expect(await handler.apply(w.client, event, merge)).toEqual({
        outcome: "already-present",
        cloudRef: target,
        businessDate: DAY,
      });
      const mapped = await w.q(
        "SELECT record_type, local_id, cloud_id FROM factory_edge_pc_record_map WHERE company_id = $1 ORDER BY local_id",
        [w.companyId]
      );
      expect(mapped).toEqual([
        { record_type: "customer", local_id: PC_ID + 5, cloud_id: target },
        { record_type: "ledger_account", local_id: PC_ID + 9, cloud_id: ledger },
      ]);
    });
  });

  it("applies payment terms edited on the PC and refuses to read back another customer", async () => {
    await withFactoryWorld(async (w) => {
      const id = await rowInserter(w.one)("customers", {
        company_id: w.companyId,
        code: "K3",
        legal_name: "Terms",
        payment_terms_days: 30,
      });
      const event = pcEvent(
        w,
        phase9CustomerUpdateEnvelope({
          ...pcActor(w),
          customerId: id,
          changes: {
            legalName: { before: "Terms", after: "Terms Ltd" },
            paymentTermsDays: { before: 30, after: null },
          },
        })
      );
      const result = await phase9CustomerUpdateApplyHandler.apply(w.client, event, base);
      expect(result).toEqual({ outcome: "cloud-applied", cloudRef: id, businessDate: DAY });
      const [row] = await w.q("SELECT legal_name, payment_terms_days FROM customers WHERE id = $1", [id]);
      expect(row).toEqual({ legal_name: "Terms Ltd", payment_terms_days: null });
      expect(await phase9CustomerUpdateApplyHandler.verify(w.client, event, result)).toBe(true);
      expect(await phase9CustomerUpdateApplyHandler.verify(w.client, event, { ...result, cloudRef: id + 1 })).toBe(
        false
      );
    });
  });
});

describe("suppliers from an offline PC", () => {
  const handler = phase9SupplierCreateApplyHandler;

  it("creates once, and refuses a merge into a supplier that is gone", async () => {
    await withFactoryWorld(async (w) => {
      const event = supplierEvent(w, {});
      await expectHeld(handler.apply(w.client, event, { overrideConflicts: [] }), "PHASE9_PC_RECORD_SITE_MISSING");
      await expectHeld(
        handler.apply(w.client, event, {
          ...base,
          overrideConflicts: [PHASE9_SUPPLIER_DUPLICATE_CONFLICT],
          mergeInto: MISSING_ID,
        }),
        "PHASE9_SUPPLIER_MERGE_TARGET_MISSING",
        { mergeInto: MISSING_ID }
      );
      const applied = await handler.apply(w.client, event, base);
      expect(applied.outcome).toBe("cloud-applied");
      expect(await handler.apply(w.client, event, base)).toEqual({ ...applied, outcome: "already-present" });
      expect(await handler.verify(w.client, event, applied)).toBe(true);
      expect(await handler.verify(w.client, event, { ...applied, cloudRef: applied.cloudRef + 1 })).toBe(false);
      expect(await w.q("SELECT legal_name FROM suppliers WHERE company_id = $1", [w.companyId])).toEqual([
        { legal_name: "Offline Supplier" },
      ]);
    });
  });

  it("names the look-alike's phone and clears a field the PC emptied", async () => {
    await withFactoryWorld(async (w) => {
      const known = await rowInserter(w.one)("suppliers", {
        company_id: w.companyId,
        code: "S1",
        legal_name: "Offline supplier",
        email: "a@b.test",
      });
      await expectHeld(handler.apply(w.client, supplierEvent(w, {}), base), PHASE9_SUPPLIER_DUPLICATE_CONFLICT, {
        candidates: [{ supplierId: known, code: "S1", legalName: "Offline supplier", phone: null }],
      });
      const update = phase9SupplierUpdateApplyHandler;
      const event = supplierEdit(w, known, { email: { before: "a@b.test", after: null } });
      const result = await update.apply(w.client, event, base);
      expect(result.outcome).toBe("cloud-applied");
      expect(await w.q("SELECT email FROM suppliers WHERE id = $1", [known])).toEqual([{ email: "" }]);
      expect(await update.verify(w.client, event, result)).toBe(true);
      expect(await update.verify(w.client, event, { ...result, cloudRef: known + 1 })).toBe(false);
      // The cloud already holds what the PC wrote: nothing to do.
      expect(await update.apply(w.client, event, base)).toEqual({
        outcome: "already-present",
        cloudRef: known,
        businessDate: DAY,
      });
      const audits = await w.q("SELECT action FROM audit_log WHERE table_name = 'suppliers' AND record_id = $1", [
        known,
      ]);
      expect(audits).toEqual([{ action: "update" }]);
    });
  });
});

describe("ledger accounts from an offline PC", () => {
  const handler = phase9LedgerAccountApplyHandler;
  const approved = { ...base, overrideConflicts: [PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT] };

  it("creates the approved account with its opening side, once", async () => {
    await withFactoryWorld(async (w) => {
      const event = accountEvent(w, { openingBalance: "12", openingBalanceSide: "Cr", accountType: "Liability" });
      await expectHeld(handler.apply(w.client, event, { overrideConflicts: [] }), "PHASE9_PC_RECORD_SITE_MISSING");
      await expectHeld(
        handler.apply(w.client, event, { ...approved, mergeInto: MISSING_ID }),
        "PHASE9_LEDGER_ACCOUNT_MERGE_TARGET_MISSING",
        { mergeInto: MISSING_ID }
      );
      const applied = await handler.apply(w.client, event, approved);
      expect(applied.outcome).toBe("cloud-applied");
      const [row] = await w.q(
        "SELECT name, opening_balance::text, opening_balance_side FROM ledger_accounts WHERE id = $1",
        [applied.cloudRef]
      );
      expect(row).toEqual({ name: "Offline Freight", opening_balance: "12.00", opening_balance_side: "Cr" });
      expect(await handler.apply(w.client, event, approved)).toEqual({ ...applied, outcome: "already-present" });
      expect(await handler.verify(w.client, event, applied)).toBe(true);
      expect(await handler.verify(w.client, event, { ...applied, cloudRef: applied.cloudRef + 1 })).toBe(false);
    });
  });

  it("holds an edit for review, applies it, and refuses what the account rules refuse", async () => {
    await withFactoryWorld(async (w) => {
      const edit = phase9LedgerAccountEditApplyHandler;
      const reviewed = { overrideConflicts: [PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT] };
      const id = await rowInserter(w.one)("ledger_accounts", {
        company_id: w.companyId,
        code: `${w.tag}E`,
        name: "Yard costs",
        account_type: "Expense",
      });
      const event = accountEdit(w, id, {
        subType: { before: null, after: "Direct Expense" },
        openingBalance: { before: "0.00", after: "40.00" },
        openingBalanceSide: { before: null, after: "Dr" },
      });
      await expectHeld(
        edit.apply(w.client, accountEdit(w, MISSING_ID, { name: { before: "x", after: "y" } }), reviewed),
        "PHASE9_LEDGER_ACCOUNT_MISSING",
        { ledgerAccountId: MISSING_ID }
      );
      await expectHeld(edit.apply(w.client, event, base), PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT, {
        ledgerAccountId: id,
        cloudNow: expect.objectContaining({ subType: null }),
      });
      const result = await edit.apply(w.client, event, reviewed);
      expect(result).toEqual({ outcome: "cloud-applied", cloudRef: id, businessDate: DAY });
      expect(await w.q("SELECT sub_type, opening_balance::text FROM ledger_accounts WHERE id = $1", [id])).toEqual([
        { sub_type: "Direct Expense", opening_balance: "40.00" },
      ]);
      expect(await edit.verify(w.client, event, result)).toBe(true);
      expect(await edit.verify(w.client, event, { ...result, cloudRef: MISSING_ID })).toBe(false);
      const cleared = accountEdit(w, id, { subType: { before: "Direct Expense", after: null } });
      expect(await edit.verify(w.client, cleared, result)).toBe(false);
      await edit.apply(w.client, cleared, reviewed);
      expect(await edit.verify(w.client, cleared, result)).toBe(true);
      // Last: the database's own tree guard refuses an account as its own parent and ends this transaction.
      await expectHeld(
        edit.apply(w.client, accountEdit(w, id, { parentId: { before: null, after: id } }), reviewed),
        "PHASE9_LEDGER_ACCOUNT_EDIT_REFUSED"
      );
    });
  });
});
