/** Accounting requests that are refused, and reads that fail, leave the books as they were. Everything is rolled back. */
import { describe, expect, it, vi } from "vitest";

import type { purchaseOrders } from "../shared/schema";
import { db, type DbTransaction } from "../server/db";
import { registerVoucherTransferOnlyRoutes } from "../server/routes/vouchers/transfer/transfer";
import { validateVoucherWithEntriesUpdate } from "../server/services/vouchers/transfer/validateVoucherWithEntriesUpdate";
import { registerVoucherWithEntriesRoutes } from "../server/routes/vouchers/transfer/with-entries-parts";
import { resolveCustomerLinkedLedgersTx } from "../server/services/accounting/centralGenericVoucherCreate";
import { createDatabasePostingDependencies } from "../server/services/accounting/database-posting-dependencies/databasePostingDependencies";
import { ledgerShapeChecks } from "../server/services/accounting/integrity/ledgerShapeChecks";
import { findLedgerAccountByRoleName } from "../server/services/accounting/ledgerRoleIdentity";
import { loadErpVoucherSidebarAccounts } from "../server/services/accounting/loadErpVoucherSidebarAccounts";
import { syncFactoryInvoiceTx } from "../server/services/accounting/perpetualInventory/factoryInvoice";
import { bootstrapRecurringJournalFromEnvironment } from "../server/services/accounting/recurringJournalBootstrap";
import { syncContainerTotals } from "../server/services/containers/accounting/syncContainerTotals";
import { deleteVoucher } from "../server/storage/accounting/voucher-writes";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
const body = {
  voucher: { voucherType: "Journal" },
  entries: [
    { accountType: "ledger", accountId: 1, debitAmount: "1", creditAmount: "0" },
    { accountType: "ledger", accountId: 2, debitAmount: "0", creditAmount: "1" },
  ],
};

describe("changing a voucher with its lines", () => {
  it("needs the voucher's own company and a role that edits vouchers", async () => {
    await withFactoryWorld(async (w) => {
      const id = await voucherOf(w, []);
      const attempt = (companyId: number, role: string) =>
        validateVoucherWithEntriesUpdate({ voucherIdParam: String(id), companyId, role, body } as Parameters<
          typeof validateVoucherWithEntriesUpdate
        >[0]);
      await expect(attempt(w.companyId + 1, "Admin")).rejects.toMatchObject({
        status: 403,
        body: { message: "Access denied: Voucher belongs to a different company" },
      });
      await expect(attempt(w.companyId, "Viewer")).rejects.toMatchObject({
        status: 403,
        body: { message: "Insufficient permissions to edit vouchers" },
      });
    });
  });

  it("answers an error and keeps the lines when a line is not a line or the voucher cannot be read", async () => {
    await withFactoryWorld(async (w) => {
      const [a, b] = [await ledgerOf(w, "A", "Asset"), await ledgerOf(w, "B", "Expense")];
      const id = await voucherOf(w, [
        [a, "5", "0"],
        [b, "0", "5"],
      ]);
      const before = await linesOf(w, id);
      const lines = await routeAlone(w, registerVoucherWithEntriesRoutes)
        .put(`/api/vouchers/${id}/with-entries`)
        .send({ voucher: body.voucher, entries: [null, null] });
      expect([lines.status, lines.body.message]).toEqual([400, "Invalid request data"]);
      const transfer = await whileFailing(w, /from "vouchers"/, () =>
        routeAlone(w, registerVoucherTransferOnlyRoutes)
          .patch(`/api/vouchers/${id}/transfer`)
          .send({ sourceLocationId: 1, destinationLocationId: 2, items: [{ stockItemId: 1, quantity: "1" }] })
      );
      expect([transfer.status, transfer.body.message]).toEqual([500, expect.any(String)]);
      expect(await linesOf(w, id)).toEqual(before);
    });
  });

  it("a voucher that does not exist cannot be deleted", async () => {
    await withFactoryWorld(async () => {
      await expect(deleteVoucher(2147483000)).rejects.toThrow("Voucher not found");
    });
  });
});

it("a repeat of an old posting is matched to its audit record, which must name the same source", async () => {
  await withFactoryWorld(async (w) => {
    const insert = (await stockRows(w)).insert;
    const mark = (key: string, changes: unknown) =>
      insert("audit_log", {
        company_id: w.companyId,
        user_id: w.userId,
        username: w.username,
        action: "create",
        table_name: "accounting_posting_idempotency",
        record_identifier: key,
        changes: JSON.stringify(changes),
      });
    const { idempotency } = createDatabasePostingDependencies();
    const find = (idempotencyKey: string) =>
      inTx((tx) =>
        idempotency.findExisting({
          tx,
          companyId: w.companyId,
          source: { sourceType: "journal", sourceId: "1", idempotencyKey },
          requestFingerprint: "f",
        })
      );
    await mark(`${w.tag}a`, {});
    await mark(`${w.tag}b`, { sourceType: { new: "journal" }, sourceId: { new: "2" } });
    expect(await find(`${w.tag}none`)).toBeNull();
    await expect(find(`${w.tag}a`)).rejects.toMatchObject({ code: "POSTING_IDEMPOTENCY_CORRUPT" });
    await expect(find(`${w.tag}b`)).rejects.toMatchObject({
      code: "POSTING_IDEMPOTENCY_CONFLICT",
      message: `Idempotency key ${w.tag}b is already bound to journal:2`,
    });
  });
});

it("a customer's linked ledger decides the line, and the voucher form shows its balance on that ledger", async () => {
  await withFactoryWorld(async (w) => {
    const { insert } = await stockRows(w);
    const [own, other] = [await ledgerOf(w, "CUST", "Asset"), await ledgerOf(w, "OTHER", "Asset")];
    const customer = await insert("customers", {
      company_id: w.companyId,
      code: `${w.tag}K`,
      legal_name: "Customer",
      ledger_account_id: own,
    });
    await voucherOf(w, [
      [own, "25", "0", { customer_id: customer }],
      [other, "0", "25"],
    ]);
    const resolve = (ledgerAccountId: number | null) =>
      inTx((tx) =>
        resolveCustomerLinkedLedgersTx({
          tx,
          companyId: w.companyId,
          entries: [{ customerId: customer, ledgerAccountId }],
        })
      );
    await expect(resolve(other)).rejects.toMatchObject({ code: "POSTING_LINKED_LEDGER_MISMATCH" });
    expect(await resolve(null)).toEqual([expect.objectContaining({ ledgerAccountId: own })]);
    const sidebar = JSON.stringify(await loadErpVoucherSidebarAccounts(w.companyId));
    expect(sidebar).toContain(`"id":${own},"type":"ledger","name":"CUST","code":"CUST","balance":25}`);
  });
});

it("two accounts with the name of one accounting role are not guessed between", async () => {
  await withFactoryWorld(async (w) => {
    const role = `${w.tag} Role`;
    await ledgerOf(w, "R1", "Asset", { name: role });
    expect(await findLedgerAccountByRoleName(db, w.companyId, role)).toMatchObject({ code: "R1" });
    const renamed = await ledgerOf(w, "R2", "Asset");
    await (
      await stockRows(w)
    ).insert("audit_log", {
      company_id: w.companyId,
      user_id: w.userId,
      username: w.username,
      action: "update",
      table_name: "ledger_accounts",
      record_id: renamed,
      changes: JSON.stringify({ name: { old: role, new: "R2" } }),
    });
    await expect(findLedgerAccountByRoleName(db, w.companyId, role)).rejects.toThrow(/Multiple ledger accounts match/);
  });
});

it("an invoice whose truck receivables are posted is not posted again as a full invoice", async () => {
  await withFactoryWorld(async (w) => {
    const { insert } = await stockRows(w);
    await asStoredEvidence(w, () =>
      insert("factory_dispatch_trip_financials", {
        company_id: w.companyId,
        dispatch_id: 1,
        order_id: 77,
        status: "POSTED",
        closure_history_id: 1,
        snapshot_revision: 1,
        posting_revision: 1,
        source_fingerprint: "a".repeat(64),
        manifest_fingerprint: "b".repeat(64),
        valuation_date: "2026-06-15",
        fx_rate: "1",
        posted_at: "2026-06-15",
        posted_by_user_id: w.userId,
      })
    );
    await expect(inTx((tx) => syncFactoryInvoiceTx(tx, w.companyId, 77))).rejects.toThrow(
      /DISPATCH_CONSOLIDATION_REQUIRED/
    );
  });
});

describe("a read that fails", () => {
  it("leaves the parent account check empty and names the container whose totals were not updated", async () => {
    await withFactoryWorld(async (w) => {
      const account = await ledgerOf(w, "SELF", "Asset");
      await asStoredEvidence(w, () => w.q("UPDATE ledger_accounts SET parent_id=id WHERE id=$1", [account]));
      const parents = async () =>
        JSON.stringify((await ledgerShapeChecks(w.companyId)).filter((check) => /parent/.test(check.key)));
      expect(await parents()).toContain("SELF");
      expect(await whileFailing(w, /parent_other_class/, parents)).not.toContain("SELF");

      const errors: string[] = [];
      const order = { containerId: 5, companyId: w.companyId } as typeof purchaseOrders.$inferSelect;
      await whileFailing(w, /"containers"/, () => syncContainerTotals([order], [w.companyId], errors));
      expect(errors).toEqual([expect.stringMatching(/^Container 5: The database did not finish\./)]);
    });
  });

  it("does not stop the start-up of the recurring journal, which then sets up nothing", async () => {
    await withFactoryWorld(async (w) => {
      const id = await voucherOf(w, []);
      const [{ voucher_number }] = await w.q<{ voucher_number: string }>(
        "SELECT voucher_number FROM vouchers WHERE id=$1",
        [id]
      );
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_COMPANY_ID", String(w.companyId));
      vi.stubEnv("RECURRING_JOURNAL_BOOTSTRAP_VOUCHER_NUMBER", voucher_number);
      try {
        await whileFailing(w, /from "vouchers"/, () => bootstrapRecurringJournalFromEnvironment());
      } finally {
        vi.unstubAllEnvs();
      }
      expect(await w.q("SELECT id FROM recurring_journals WHERE company_id=$1", [w.companyId])).toEqual([]);
    });
  });
});
