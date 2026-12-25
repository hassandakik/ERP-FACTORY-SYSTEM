/** The move of purchasing to Properties, and what a linked sale and an older container need on this database. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { assertHistoricalReceiptAccountingTx } from "../server/services/intercompany/historical-receipt/historicalReceiptAccounting";
import { linkedContainerSaleAccountsTx } from "../server/services/intercompany/linkedContainerSaleAccounts";
import { collectCutoverStockMovementEvidence } from "../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { kinshasaEurogulfStockGroupId } from "../server/services/intercompany/payment-core/kinshasaEurogulfCatalog";
import {
  archiveUnconvertedPoHistory,
  includeEnrollmentCompanies,
} from "../server/services/intercompany/payment-core/propertiesParentCutoverHistory";
import { runWithDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rowInserter } from "./helpers/insertRow";
import { refusal, stockOf } from "./helpers/money99aReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";

import { runLinkedReceiptCorrection } from "../server/services/intercompany/runLinkedReceiptCorrection";
import { committedHistoricalTrade } from "./helpers/committedHistoricalTrade";

afterEach(() => vi.unstubAllEnvs());

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
const DAY = { expectedPostingDate: "2026-06-20", expectedVersion: 1 };

it("a container sale needs the active accounts of the receiving company", async () => {
  await withRolledBackPool(async (client) => {
    const w = await createIntercompanyTradeWorld(client);
    const companyId = w.destinationCompanyId;
    const customerId = await rowInserter(w.one)("customers", {
      ...{
        company_id: companyId,
        code: "C1",
        legal_name: "Buyer",
        ledger_account_id: w.accounts.destinationGitAccountId,
      },
    });
    const accounts = () =>
      inTx((tx) =>
        linkedContainerSaleAccountsTx(tx, {
          companyId,
          customerId,
          hasCommission: false,
          inventoryAccountId: 1,
          git: false,
        })
      );
    await expect(accounts()).rejects.toThrow("Missing or ambiguous active destination sales revenue account");
    const revenue = await w.one(
      "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'SALES_REV','Sales','Income') RETURNING id",
      [companyId]
    );
    expect(await accounts()).toMatchObject({
      salesAccountId: revenue,
      customerLedgerId: w.accounts.destinationGitAccountId,
    });
  });
});

describe("the move of purchasing to Properties", () => {
  it("reads and archives exactly the reviewed companies' records", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const own = { poId: trade.sourcePoId, companyId: w.sourceCompanyId, originalPoNumber: "PO1", status: "recorded" };
      type History = Parameters<typeof archiveUnconvertedPoHistory>[1];
      const row = {
        ...own,
        originalPurchaseVoucherId: null,
        originalParentCompanyId: null,
        originalParentVoucherId: null,
      };
      const archived = await inTx((tx) =>
        archiveUnconvertedPoHistory(tx, [row] as object as History, "a".repeat(64), true)
      );
      expect(archived).toEqual([trade.sourcePoId]);
      expect(
        await inTx((tx) => collectCutoverStockMovementEvidence(tx, [w.destinationCompanyId], [w.stockItemId]))
      ).toEqual([]);
      const pairs = [{ companyId: w.destinationCompanyId }] as object as Parameters<
        typeof includeEnrollmentCompanies
      >[2];
      const include = (authorizedCompanyIds: number[]) =>
        runWithDatabaseScopeRuntimeContext(
          {
            ...{
              kind: "tenant",
              companyId: w.sourceCompanyId,
              authorizedCompanyIds,
              scopeMode: "authorized-companies",
            },
          } as object as Parameters<typeof runWithDatabaseScopeRuntimeContext>[0],
          () => inTx((tx) => includeEnrollmentCompanies(tx, w.sourceCompanyId, pairs))
        );
      await expect(include([])).rejects.toThrow("requires the verified Properties and ERP company scope");
      await include([w.destinationCompanyId]);
      const supplier = { code: "EG", legalName: "Eurogulf FZE" };
      const group = () => inTx((tx) => kinshasaEurogulfStockGroupId(tx, 13, [8], supplier));
      const catalogue: [string, unknown[]] = [
        "INSERT INTO stock_groups(id,company_id,code,name,active) VALUES(2147480000,8,'3AP','3AP',TRUE)",
        [],
      ];
      expect(await group()).toBeUndefined();
      let found: number | undefined;
      await refusal(w, catalogue, async () => (found = await group()));
      expect(found).toBe(2147480000);
    });
  });

  it("a historical container is received with its proven accounts and reversed to the exact stock before", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-supplier");
      const { w, seed } = t;
      const accounting = (over: object) =>
        inTx((tx) =>
          assertHistoricalReceiptAccountingTx(
            tx,
            {
              ...{ trade: { id: t.tradeId, destinationCompanyId: seed.erp }, originKind: "historical-po" },
              ...{ policy: { destinationSupplierId: 1 }, destination: { po: { voucherId: 1 } }, imported: {} },
              historicalReceiptBasis: { mode: "historical-periodic", accountId: w.accounts.destinationGitAccountId },
              ...over,
            } as object as Parameters<typeof assertHistoricalReceiptAccountingTx>[1],
            "2026-06-20"
          )
        );
      await expect(accounting({ originKind: "excel" })).rejects.toThrow(
        "Historical receipt accounting is rehearsal-only"
      );
      await expect(accounting({ policy: {} })).rejects.toThrow("Historical destination posting evidence missing");
      await expect(accounting({})).rejects.toThrow("Original destination accounting basis account changed");
      await w.q("SAVEPOINT cutover");
      await w.q(
        "INSERT INTO gl_inventory_cutovers(company_id,effective_from,opening_plan,applied_by) VALUES($1,'2026-06-01','{}','x')",
        [seed.erp]
      );
      await expect(accounting({})).rejects.toThrow("Inventory accounting basis changed since historical conversion");
      await w.q("ROLLBACK TO SAVEPOINT cutover");

      const before = await stockOf(w, seed.erp);
      const { receiptId } = await t.receive();
      expect(await stockOf(w, seed.erp)).not.toEqual(before);
      await runLinkedReceiptCorrection(
        {
          ...{ action: "reverse", receiptId, requestKey: `${w.tag}-reverse`, currentDay: "2026-06-25" },
          ...{ confirmedErroneousCharges: true, reason: "Wrong container was counted" },
          ...DAY,
        },
        w.identity(seed.erp)
      );
      expect([before, await stockOf(w, seed.erp)]).toEqual([[], [{ quantity: 0, value: 0 }]]);
    });
  });
});
