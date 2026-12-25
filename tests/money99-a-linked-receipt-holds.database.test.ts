/** Suspending and restoring a linked receipt, and its local charges: stock and journals return exactly, or not at all. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { holdLinkedReceiptTx } from "../server/services/intercompany/holdLinkedReceiptTx";
import {
  postLinkedLocalChargesTx,
  type LinkedLocalCharge,
} from "../server/services/intercompany/receipt/linkedReceiptLocalCharges";
import { loadTradeTx, type EditIdentity } from "../server/services/intercompany/tradeSync";
import { committedHistoricalTrade } from "./helpers/committedHistoricalTrade";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { receivedFromExcel, refusal, stockOf } from "./helpers/money99aReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

describe("a receipt taken back and put back", () => {
  it("returns the same stock and value, and only from the state the user saw", async () => {
    await withRolledBackPool(async (client) => {
      const { w, companyId, suspend, restore } = await receivedFromExcel(client);
      const full = await stockOf(w, companyId);
      expect(full).toEqual([{ quantity: 1, value: 100 }]);
      expect(await refusal(w, null, () => suspend({ expectedPostingDate: "2026-06-19" }))).toBe(
        "Refresh the linked offload before correcting it"
      );
      expect(await refusal(w, null, () => suspend({ correctionDate: "2026-06-19" }))).toBe(
        "Suspension cannot be dated before the original offload"
      );
      await suspend();
      expect(await stockOf(w, companyId)).toEqual([]);
      expect(await refusal(w, null, () => restore({ postingDate: "2026-02-30" }))).toBe(
        "Invalid linked receipt restoration"
      );
      expect(await refusal(w, null, () => restore({ expectedPostingDate: "2026-06-19" }))).toBe(
        "Refresh the suspended offload before restoring it"
      );
      expect(await refusal(w, null, () => restore({ postingDate: "2026-06-21" }))).toBe(
        "Restore date cannot be before the suspension"
      );
      await restore();
      expect(await stockOf(w, companyId)).toEqual(full);
    });
  });

  it("is not put back when the suspension's journals were changed", async () => {
    await withRolledBackPool(async (client) => {
      const { w, companyId, suspend, restore } = await receivedFromExcel(client);
      await suspend();
      const reversal = `(SELECT max(id) FROM vouchers WHERE company_id = $1)`;
      expect(
        await refusal(w, [`UPDATE vouchers SET total_amount = 99 WHERE id = ${reversal}`, [companyId]], () => restore())
      ).toBe("Suspension journals no longer match the original accounting");
      const payload = (path: string, value: string): [string, unknown[]] => [
        `UPDATE intercompany_audit_events SET payload = jsonb_set(payload, $3::text[], $1::jsonb)
          WHERE event_type = 'intercompany-linked-receipt-lifecycle' AND source_company_id = $2`,
        [value, w.sourceCompanyId, path],
      ];
      expect(await refusal(w, payload("{journals}", "[]"), () => restore())).not.toBe("accepted");
      expect(await stockOf(w, companyId)).toEqual([]);
    });
  });
});

describe("the stock hold of a receipt in periodic books", () => {
  it("takes out and puts back the exact quantity and cost, and refuses when the stock moved meanwhile", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-supplier");
      const { w, seed } = t;
      const { receiptId } = await t.receive();
      const hold = (action: "suspend" | "restore", expectedVersion: number, businessDate: string) =>
        db.transaction((tx) =>
          holdLinkedReceiptTx(tx, {
            companyId: seed.erp,
            receiptId,
            expectedVersion,
            businessDate,
            action,
            actor: { userId: w.userId, reason: "Container still under inspection" },
          })
        );
      const full = await stockOf(w, seed.erp);
      expect(await refusal(w, null, () => hold("suspend", 1, "2026-06-19"))).toBe(
        "The receiving location or hold date is invalid."
      );
      const perpetual: [string, unknown[]] = [
        `INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan, status)
         VALUES ($1, '2026-06-01', '{}', 'ACTIVE')`,
        [seed.erp],
      ];
      expect(await refusal(w, perpetual, () => hold("suspend", 1, "2026-06-22"))).toMatch(
        /carries inventory in the ledger|perpetual/i
      );
      await hold("suspend", 1, "2026-06-22");
      const held = await stockOf(w, seed.erp);
      expect(held).not.toEqual(full);
      expect(await refusal(w, null, () => hold("restore", 2, "2026-06-21"))).toBe(
        "The suspension date or stock proof is incomplete."
      );
      expect(
        await refusal(w, ["UPDATE inventory SET quantity = quantity + 1 WHERE company_id = $1", [seed.erp]], () =>
          hold("restore", 2, "2026-06-23")
        )
      ).toBe("Stock changed while suspended; review the receiving shop before restoring.");
      expect(await stockOf(w, seed.erp)).toEqual(held);
      await hold("restore", 2, "2026-06-23");
      expect(await stockOf(w, seed.erp)).toEqual(full);
    });
  });
});

describe("local charges on a linked receipt", () => {
  it("are paid by the receiving company from an account that can owe or pay them, once", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const company = w.destinationCompanyId;
      const stock = await w.ledger(company, "STOCK", "Asset");
      const income = await w.ledger(company, "INCOME", "Income");
      const agent = await w.ledger(company, "AGENT", "Liability");
      const post = (over: { actor?: EditIdentity; from?: number; revision?: string } = {}) =>
        db.transaction(async (tx) => {
          const data = await loadTradeTx(tx, trade.tradeId, true);
          const charges: LinkedLocalCharge[] = [
            { kind: "transport", description: "Transport", amount: "11.50", creditAccountId: over.from ?? agent },
          ];
          const actor = over.actor ?? w.identity(company);
          return postLinkedLocalChargesTx(tx, data, stock, "git", "2026-06-20", actor, charges, false, over.revision);
        });
      await expect(post({ actor: w.identity(w.sourceCompanyId) })).rejects.toThrow("from the receiving ERP company");
      await expect(post({ from: income })).rejects.toThrow("Local charges must be paid from a cash, bank, asset");
      await expect(post({ revision: "second-receipt" })).rejects.toThrow("require a first confirmed Excel receipt");
      const posted = await post();
      expect(posted.total).toBe("11.50");
      await expect(post()).rejects.toThrow("exists without matching completed receipt");
      expect(
        await w.q(
          `SELECT e.ledger_account_id AS account, e.debit_amount::float8 AS debit, e.credit_amount::float8 AS credit
             FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
            WHERE v.company_id = $1 AND v.voucher_type = 'Payment' ORDER BY debit DESC`,
          [company]
        )
      ).toEqual([
        { account: stock, debit: 11.5, credit: 0 },
        { account: agent, debit: 0, credit: 11.5 },
      ]);
    });
  });
});
