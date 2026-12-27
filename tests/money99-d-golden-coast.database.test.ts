/** Golden Coast money: account roles that no longer fit, half-recorded postings and stock without a cost stop the posting. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { findReplayedAutomaticTransfer } from "../server/routes/sp/golden-coast-pos-sale-registration/goldenCoastAutoHadiFindReplayedAutomaticTransfer";
import {
  ensureCurrentInventoryLots,
  resolvePhase6Accounts,
} from "../server/routes/sp/golden-coast-pos-sale-registration/ensureCurrentInventoryLots";
import {
  gcSalesCashSignedBalance,
  listCashAccounts,
} from "../server/routes/sp/golden-coast-hadi-transfer/findReplayedTransfer";
import {
  creditBalance,
  resolveAccounts,
} from "../server/routes/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementRoutesCreditBalance";
import { resolveRoleAccounts } from "../server/routes/sp/spGoldenCoastContainerOffloadRoutesValidateFundingAccount";
import { loadGoldenCoastSettlementForDelete } from "../server/services/vouchers/loadGoldenCoastSettlementForDelete";
import { goldenCoastPhase7IdempotencyKey } from "../server/services/accounting/golden-coast-hadi-transfer/goldenCoastHadiTransferHelpers";
import { clearLots, setupGoldenCoastPhase5Fixture, type GoldenCoastPhase5Fixture } from "./helpers/goldenCoastFixture";
import { rowInserter } from "./helpers/insertRow";
import { failStatements } from "./helpers/money99bStock";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const TRANSFER = "/api/sp/golden-coast/phase7/sales-cash-transfer";
const DAY = "2026-09-05";

type World = {
  fixture: GoldenCoastPhase5Fixture;
  companyId: number;
  client: Parameters<typeof failStatements>[0]["client"];
  q: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  insert: ReturnType<typeof rowInserter>;
};

function goldenCoast(work: (world: World) => Promise<void>) {
  return withRolledBackPool(async (client) => {
    const fixture = await setupGoldenCoastPhase5Fixture("m99dgc");
    const q = async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[];
    const insert = rowInserter(async (sql, params) => Number((await q<{ id: number }>(sql, params))[0]?.id));
    const setup = await fixture.agent
      .post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`)
      .send({ confirmation: "CHANGE SP SETUP", reason: "Provision Golden Coast", idempotencyKey: "m99dgc-setup" });
    expect(setup.status, setup.text).toBe(200);
    await work({ fixture, companyId: fixture.ctx.companyId, client, q, insert });
  });
}

/** Changes the account type behind one role; the role keeps its account. */
const retype = ({ q, companyId }: World, subType: string, type: string) =>
  q("UPDATE ledger_accounts SET account_type = $3 WHERE company_id = $1 AND sub_type = $2 AND deleted_at IS NULL", [
    companyId,
    subType,
    type,
  ]);

describe("a Golden Coast account role", () => {
  it("whose account has another type stops equity settlement, funding and sales", () =>
    goldenCoast(async (w) => {
      await expect(resolveAccounts(db, w.companyId)).resolves.toBeDefined();
      await expect(resolvePhase6Accounts(db, w.companyId)).resolves.toBeDefined();
      await retype(w, "sp_goods_otw", "Income");
      await expect(resolveRoleAccounts(db, w.companyId)).rejects.toThrow(/role stock_otw must use/);
      await retype(w, "gc_owner_capital", "Income");
      await expect(resolveAccounts(db, w.companyId)).rejects.toThrow(/must use account type/);
      await w.q("UPDATE ledger_accounts SET account_type = 'Asset' WHERE id = $1", [w.fixture.cogsAccountId]);
      await expect(resolvePhase6Accounts(db, w.companyId)).rejects.toMatchObject({ code: "GC_PHASE6_ROLES_INVALID" });
      await w.q("UPDATE ledger_accounts SET deleted_at = now() WHERE id = $1", [w.fixture.cogsAccountId]);
      await expect(resolvePhase6Accounts(db, w.companyId)).rejects.toMatchObject({ code: "GC_PHASE6_ROLES_INVALID" });
    }));

  it("deleted while its balance is read is an error, never a zero balance", () =>
    goldenCoast(async (w) => {
      const cash = w.fixture.saleSideAccountId;
      expect(Number(await gcSalesCashSignedBalance(db, w.companyId, cash))).toBe(0);
      expect(Number(await creditBalance(db, w.companyId, cash, "GC Sales Cash"))).toBe(0);
      await w.q("UPDATE ledger_accounts SET active = false WHERE id = $1", [cash]);
      await expect(gcSalesCashSignedBalance(db, w.companyId, cash)).rejects.toThrow(/disappeared/);
      await expect(creditBalance(db, w.companyId, cash, "GC Sales Cash")).rejects.toThrow("GC Sales Cash disappeared");
    }));
});

describe("the cash accounts of a HADI transfer", () => {
  it("include banks, and a company without any cannot transfer", () =>
    goldenCoast(async (w) => {
      const bank = await w.insert("bank_accounts", {
        company_id: w.companyId,
        code: "M99DBANK",
        name: "GC bank",
        bank_name: "Bank",
        account_number: "1",
      });
      expect(await listCashAccounts(db, w.companyId)).toContainEqual({
        kind: "bank",
        id: bank,
        name: "GC bank",
        type: "Bank Account",
      });
      const both = [w.companyId, w.fixture.hadiCompanyId];
      await w.q("UPDATE bank_accounts SET active = false WHERE company_id = ANY($1)", [both]);
      await w.q(
        "UPDATE ledger_accounts SET active = false WHERE company_id = ANY($1) AND (account_type IN ('Cash', 'Bank'))",
        [both]
      );
      const ready = await w.fixture.agent.get(`${TRANSFER}/readiness?targetCompanyId=${w.fixture.hadiCompanyId}`);
      expect(ready.body.canTransfer).toBe(false);
      expect(ready.body.blockers.join(" ")).toMatch(/no active cash or bank account/);
    }));
});

describe("an automatic HADI collection", () => {
  it("recorded in one company only, or for another payment, is not taken as done", () =>
    goldenCoast(async (w) => {
      const pair = {
        goldenCoastCompanyId: w.companyId,
        goldenCoastCompanyName: "GC",
        hadiCompanyId: w.fixture.hadiCompanyId,
        hadiCompanyName: "HADI",
      };
      const digest = "a".repeat(64);
      const replay = () => db.transaction((tx) => findReplayedAutomaticTransfer(tx, pair, "m99dgc-sale-0001", digest));
      const post = async (company_id: number, role: "golden_coast" | "hadi") => {
        const voucher_id = await w.insert("vouchers", {
          company_id,
          voucher_number: `M99D-${role}`,
          voucher_type: "Journal",
          voucher_date: DAY,
          total_amount: "5",
        });
        await w.insert("accounting_posting_requests", {
          company_id,
          voucher_id,
          source_type: "test",
          source_id: `other:${role}`,
          idempotency_key: goldenCoastPhase7IdempotencyKey(w.companyId, "m99dgc-sale-0001", role),
          request_fingerprint: "0".repeat(64),
        });
      };
      expect(await replay()).toBeNull();
      await post(w.companyId, "golden_coast");
      await expect(replay()).rejects.toMatchObject({ code: "GC_PHASE6_AUTO_HADI_IDEMPOTENCY_INCONSISTENT" });
      await post(pair.hadiCompanyId, "hadi");
      await expect(replay()).rejects.toMatchObject({ code: "GC_PHASE6_AUTO_HADI_IDEMPOTENCY_CONFLICT" });
    }));

  it("is not half deleted: a cash transfer needs both companies", () =>
    goldenCoast(async (w) => {
      const anchor = {
        clientSaleId: "m99dgc-alone",
        digest: "a".repeat(64),
        role: "gc_cash_transfer" as const,
        phase: "posting" as const,
        revision: "create",
        reversalRevision: null,
      };
      await expect(loadGoldenCoastSettlementForDelete("m99dgc-alone", true, anchor, w.companyId)).rejects.toThrow(
        "Access denied: Voucher belongs to a different company"
      );
      await expect(loadGoldenCoastSettlementForDelete("m99dgc-alone", false, anchor, w.companyId)).resolves.toEqual({
        pairCompanyIds: [w.companyId],
      });
    }));
});

describe("Golden Coast stock", () => {
  it("without a cost cannot be sold from", () =>
    goldenCoast(async (w) => {
      const item = w.fixture.goldenCoastStockItemId;
      const { locationId } = w.fixture.ctx;
      await clearLots(w.companyId);
      await w.q("UPDATE inventory SET quantity = 5, average_rate = 0 WHERE location_id = $1 AND stock_item_id = $2", [
        locationId,
        item,
      ]);
      const lots = () => db.transaction((tx) => ensureCurrentInventoryLots(tx, w.companyId, locationId, [item], []));
      await expect(lots()).rejects.toMatchObject({ code: "GC_PHASE5_FIFO_COST_INVALID" });
      expect(await w.q("SELECT id FROM sp_stock_movements WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));

  it("sale stays when its deletion meets a failing database", () =>
    goldenCoast(async (w) => {
      const voucher = await w.insert("vouchers", {
        company_id: w.companyId,
        voucher_number: "M99D-SALE",
        voucher_type: "Sales",
        voucher_date: DAY,
        total_amount: "5",
      });
      const recover = failStatements(w, /accounting_posting_requests/);
      const res = await w.fixture.agent.delete(`/api/vouchers/${voucher}`);
      recover();
      expect(res.status).toBe(500);
      expect(await w.q("SELECT deleted_at FROM vouchers WHERE id = $1", [voucher])).toEqual([{ deleted_at: null }]);
    }));
});
