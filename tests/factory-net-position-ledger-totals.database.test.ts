import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { loadFactoryLedgerTotals } from "../server/services/factory/employee-pos/netPositionLedgerBalancesQueries";
import { buildFxWalletReportBasesFromTotals } from "../server/services/factory/fxAgentNetPositionBasis";
import type { FactoryNetPositionAsOf } from "../shared/factoryNetPositionAsOf";

const scope: FactoryNetPositionAsOf = {
  asOf: "2026-10-20",
  businessToday: "2026-10-25",
  timeZone: "UTC",
  isHistorical: true,
  historyBasis: "known-at-cutoff",
};

describe("factory ledger account aggregates", () => {
  it("retains cutoff, held-charge, employee and per-line FX rounding semantics in one row per account", async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`CREATE TEMP TABLE vouchers (
        id integer PRIMARY KEY, company_id integer, optional boolean DEFAULT false, deleted_at timestamp,
        voucher_date date DEFAULT '2026-10-19', effective_date date, created_at timestamp DEFAULT '2026-10-19'
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE voucher_entries (
        id serial PRIMARY KEY, voucher_id integer, ledger_account_id integer, employee_id integer,
        debit_amount numeric(20,2), credit_amount numeric(20,2), base_debit_amount numeric(20,6),
        base_credit_amount numeric(20,6), created_at timestamp DEFAULT '2026-10-19'
      ) ON COMMIT DROP`);
      await tx.execute(sql`INSERT INTO vouchers (id, company_id) VALUES
        (1,7),(2,7),(3,8),(4,7),(5,7),(6,7),(7,7),(8,7),(9,7),(10,7)`);
      await tx.execute(sql`UPDATE vouchers SET optional = true WHERE id = 4`);
      await tx.execute(sql`UPDATE vouchers SET effective_date = '2026-10-21' WHERE id = 5`);
      await tx.execute(sql`UPDATE vouchers SET created_at = '2026-10-23' WHERE id = 6`);
      await tx.execute(sql`UPDATE vouchers SET deleted_at = '2026-10-21' WHERE id = 7`);
      await tx.execute(sql`UPDATE vouchers SET deleted_at = '2026-10-20' WHERE id = 8`);
      await tx.execute(sql`INSERT INTO voucher_entries
        (voucher_id, ledger_account_id, debit_amount, credit_amount, base_debit_amount) VALUES
        (1,11,0.10,NULL,0.1049),(1,11,0.20,0,0.2049),(1,11,'NaN',0,NULL),
        (1,12,0.10,0,0.125),(1,13,0,4,NULL),(1,NULL,99,0,NULL),
        (2,11,999,0,NULL),(2,12,0,999,NULL),(3,11,999,0,NULL),(4,11,999,0,NULL),
        (5,11,999,0,NULL),(6,11,999,0,NULL),(7,12,0,2,NULL),(8,12,999,0,NULL)`);
      await tx.execute(sql`INSERT INTO voucher_entries (voucher_id, ledger_account_id, employee_id, credit_amount)
        VALUES (1,13,42,1.25)`);
      // A late append to an existing voucher is excluded; an entirely reinserted voucher retains its lines.
      await tx.execute(sql`INSERT INTO voucher_entries (voucher_id, ledger_account_id, credit_amount, created_at)
        VALUES (1,12,999,'2026-10-23'),(9,12,3,'2026-10-23')`);
      await tx.execute(sql`INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
        SELECT 10,14,0.01,0 FROM generate_series(1,1000)`);

      const rows = await loadFactoryLedgerTotals(7, scope, new Set([2]), [13], tx);
      const byId = new Map(rows.map((r) => [r.ledgerAccountId, r]));
      expect(rows).toHaveLength(4);
      expect(byId.get(11)).toMatchObject({ debit: "0.30", roundingOnly: true });
      expect(Number(byId.get(11)?.preciseNet)).toBe(0.3098);
      expect(byId.get(12)).toMatchObject({ debit: "0.10", credit: "5.00", roundingOnly: false });
      expect(byId.get(13)?.credit).toBe("1.25");
      expect(byId.get(14)?.debit).toBe("10.00");
      const wallets = buildFxWalletReportBasesFromTotals(
        [{ id: 11, accountType: "Asset", openingBalance: "5", openingBalanceSide: "Cr" }],
        new Set([11]),
        rows
      );
      expect(wallets.get(11)?.postedUsd.toString()).toBe("-4.7");
      expect(wallets.get(11)?.preciseUsd.toString()).toBe("-4.6902");
      const live = await loadFactoryLedgerTotals(7, { ...scope, isHistorical: false }, new Set([2]), [], tx);
      const liveById = new Map(live.map((r) => [r.ledgerAccountId, r]));
      expect(liveById.get(11)?.debit).toBe("999.30");
      expect(liveById.get(12)?.credit).toBe("1002.00");
      expect(liveById.get(13)?.credit).toBe("5.25");
    });
  });
});
