import { afterEach, describe, expect, it, vi } from "vitest";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";
import { db } from "../server/db";
import { previewStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverPreview";
import { executeStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverExecute";

afterEach(() => vi.unstubAllEnvs());

describe("Committed historical first carrier freight via the existing linked PO editor", () => {
  it("posts only verified carrier freight, mirrors both companies, preserves original vouchers and rolls back atomically", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-supplier");
      const { w, seed } = t;
      const carrier = await w.ledger(seed.properties, "AL-SHARQI", "Liability");
      const wrongCompany = await w.ledger(seed.erp, "OTHER-CARRIER", "Liability");
      const expense = await w.ledger(seed.properties, "NON-CARRIER", "Expense");
      const { agent, switchTo } = await signInOwner(w, seed.properties);
      const url = "/api/intercompany-container-trading/linked-trades/" + t.tradeId;
      const body = {
        expectedVersion: await t.version(),
        requestKey: w.tag + "-initial-freight",
        postingDate: getCompanyBusinessDate(null),
        reason: "Owner confirmed first carrier freight",
        supplierAdjustmentReference: w.tag + "-owner-confirmed",
        documentEvidence: "Owner confirms USD 9,029.89 due to Al Sharqi; no carrier document number supplied",
        confirmedNewSupplierAdjustment: true,
        lines: [{ lineLinkId: t.link.id, quantity: "1", rate: "100.00", itemName: "Bales" }],
        charges: {
          freight: "9029.89",
          surcharge: "0.00",
          fumigation: "0.00",
          documentCharges: "0.00",
          discount: "0.00",
          otherCharges: "0.00",
        },
        freightPayerChange: { creditor: { payer: "parent", accountId: carrier }, confirmedUnpaidFreight: true },
      };
      const send = (over: object = {}) => agent.patch(url).send({ ...body, ...over });
      const original = () =>
        w.q(
          "SELECT to_jsonb(v) voucher, to_jsonb(e) entry FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.id=ANY($1::int[]) ORDER BY v.id,e.id",
          [[seed.purchase, seed.payment]]
        );
      const beforeOriginal = await original();
      const amounts = () =>
        w.q(
          "SELECT p.id,p.freight,p.items_total,p.status FROM purchase_orders p JOIN intercompany_trades t ON p.id IN(t.original_supplier_po_id,t.destination_po_id) WHERE t.id=$1 ORDER BY p.id",
          [t.tradeId]
        );
      const beforeAmounts = await amounts();
      const balances = () =>
        w.q<{ account: number; value: string }>(
          "SELECT e.ledger_account_id account, sum(e.debit_amount-e.credit_amount)::numeric(20,2)::text value FROM voucher_entries e JOIN vouchers v ON e.voucher_id=v.id WHERE v.company_id IN($1,$2) AND e.ledger_account_id IN($3,$4,$5,$6) GROUP BY 1 ORDER BY 1",
          [seed.erp, seed.properties, carrier, w.accounts.sourceReceivableAccountId, seed.cash, seed.sourceCash]
        );
      const baseBalances = await balances();
      const supplier = () =>
        w.q(
          "SELECT e.supplier_id, sum(e.debit_amount-e.credit_amount)::numeric(20,2)::text value FROM voucher_entries e JOIN vouchers v ON e.voucher_id=v.id WHERE v.company_id=$1 AND e.supplier_id IS NOT NULL GROUP BY 1 ORDER BY 1",
          [seed.properties]
        );
      const beforeSupplier = await supplier();
      const partner = () =>
        w.q<{ value: string }>(
          "SELECT sum(e.debit_amount-e.credit_amount)::numeric(20,2)::text value FROM voucher_entries e JOIN vouchers v ON e.voucher_id=v.id WHERE v.company_id=$1 AND e.supplier_id=$2",
          [seed.erp, w.partnerSupplierId]
        );
      expect(await partner()).toEqual([{ value: "-100.00" }]);
      for (const id of [wrongCompany, expense, w.accounts.sourceReceivableAccountId]) {
        const denied = await send({
          freightPayerChange: { ...body.freightPayerChange, creditor: { payer: "parent", accountId: id } },
        });
        expect(denied.status).toBeGreaterThanOrEqual(400);
      }
      for (const over of [
        { postingDate: "2026-06-10" },
        { charges: { ...body.charges, documentCharges: "1.00" } },
        { lines: [{ ...body.lines[0], quantity: "2" }] },
        { confirmedNewSupplierAdjustment: false },
      ])
        expect((await send(over)).status).toBeGreaterThanOrEqual(400);
      await switchTo(seed.erp);
      expect((await send()).status).toBeGreaterThanOrEqual(400);
      await switchTo(seed.properties);
      await w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        seed.properties,
      ]);
      await switchTo(seed.properties);
      expect((await send()).status).toBeGreaterThanOrEqual(400);
      await w.q("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        seed.properties,
      ]);
      await switchTo(seed.properties);
      await w.q(
        "CREATE FUNCTION pg_temp.reject_initial_freight() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='linked-intercompany-cost-revision' THEN RAISE EXCEPTION 'forced audit failure'; END IF; RETURN NEW; END $$"
      );
      await w.q(
        "CREATE TRIGGER test_initial_freight_rollback BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_initial_freight()"
      );
      expect((await send()).status).toBeGreaterThanOrEqual(400);
      expect(await amounts()).toEqual(beforeAmounts);
      expect(await balances()).toEqual(baseBalances);
      expect(await supplier()).toEqual(beforeSupplier);
      expect(await original()).toEqual(beforeOriginal);
      await w.q("DROP TRIGGER test_initial_freight_rollback ON intercompany_audit_events");
      const done = await send();
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ landedCost: "9129.89", replayed: false });
      expect(await t.version()).toBe(body.expectedVersion + 1);
      await w.q("SET CONSTRAINTS ALL IMMEDIATE");
      await w.q("SET CONSTRAINTS ALL DEFERRED");
      expect(await original()).toEqual(beforeOriginal);
      expect(await supplier()).toEqual(beforeSupplier);
      expect(await partner()).toEqual([{ value: "-9129.89" }]);
      const resultBalances = new Map((await balances()).map((x) => [x.account, x.value]));
      const base = new Map(baseBalances.map((x) => [x.account, x.value]));
      expect(resultBalances.get(carrier)).toBe("-9029.89");
      expect(
        Number(resultBalances.get(w.accounts.sourceReceivableAccountId)) -
          Number(base.get(w.accounts.sourceReceivableAccountId))
      ).toBeCloseTo(9029.89, 2);
      expect(resultBalances.get(seed.cash)).toBe(base.get(seed.cash));
      expect(resultBalances.get(seed.sourceCash)).toBe(base.get(seed.sourceCash));
      const afterAmounts = await amounts();
      expect(afterAmounts).toEqual(beforeAmounts.map((x) => ({ ...x, freight: "9029.89" })));
      expect((await send()).body).toMatchObject({ revisionId: done.body.revisionId, replayed: true });
      expect(
        (
          await send({
            expectedVersion: await t.version(),
            requestKey: w.tag + "-second",
            supplierAdjustmentReference: w.tag + "-second-doc",
            charges: { ...body.charges, freight: "9030.00" },
          })
        ).status
      ).toBeGreaterThanOrEqual(400);
      expect(await amounts()).toEqual(afterAmounts);
      expect(await t.version()).toBe(body.expectedVersion + 1);
      // Existing freight can receive a new independent carrier invoice amount,
      // without reopening the original purchase or moving the prior liability.
      const addition = {
        ...body,
        expectedVersion: await t.version(),
        requestKey: w.tag + "-additional",
        supplierAdjustmentReference: w.tag + "-additional-doc",
        reason: "Owner confirms an additional 27.25 carrier charge",
        documentEvidence: "Verified additional fumigation recorded as carrier freight",
        charges: { ...body.charges, freight: "9057.14" },
        freightPayerChange: undefined,
        additionalCarrierFreight: true,
      };
      const add = (over: object = {}) => agent.patch(url).send({ ...addition, ...over });
      for (const over of [
        { charges: { ...addition.charges, freight: "9029.88" } },
        { charges: { ...addition.charges, surcharge: "1.00" } },
        { lines: [{ ...body.lines[0], quantity: "2" }] },
        { freightPayerChange: body.freightPayerChange },
        { postingDate: "2026-06-10" },
      ])
        expect((await add(over)).status).toBeGreaterThanOrEqual(400);
      expect(await amounts()).toEqual(afterAmounts);
      await switchTo(seed.erp);
      expect((await add()).status).toBeGreaterThanOrEqual(400);
      await switchTo(seed.properties);
      await w.q(
        "CREATE TRIGGER test_additional_carrier_rollback BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_initial_freight()"
      );
      expect((await add()).status).toBeGreaterThanOrEqual(400);
      expect(await amounts()).toEqual(afterAmounts);
      expect(await balances()).toEqual([...resultBalances].map(([account, value]) => ({ account, value })));
      await w.q("DROP TRIGGER test_additional_carrier_rollback ON intercompany_audit_events");
      const posted = await add();
      expect(posted.status, posted.text).toBe(200);
      expect(posted.body).toMatchObject({ landedCost: "9157.14", replayed: false });
      expect(await amounts()).toEqual(afterAmounts.map((x) => ({ ...x, freight: "9057.14" })));
      expect(await supplier()).toEqual(beforeSupplier);
      expect(await original()).toEqual(beforeOriginal);
      expect(await partner()).toEqual([{ value: "-9157.14" }]);
      const finalBalances = new Map((await balances()).map((x) => [x.account, x.value]));
      expect(finalBalances.get(carrier)).toBe("-9057.14");
      expect(
        Number(finalBalances.get(w.accounts.sourceReceivableAccountId)) -
          Number(resultBalances.get(w.accounts.sourceReceivableAccountId))
      ).toBeCloseTo(27.25, 2);
      expect(finalBalances.get(seed.cash)).toBe(base.get(seed.cash));
      expect(finalBalances.get(seed.sourceCash)).toBe(base.get(seed.sourceCash));
      expect((await add()).body).toMatchObject({ revisionId: posted.body.revisionId, replayed: true });
      await w.q("SET CONSTRAINTS ALL IMMEDIATE");
      await w.q("SET CONSTRAINTS ALL DEFERRED");
    });
  }, 120000);

  it("adds freight to a migrated original carrier with an unlocked original voucher and preserves both PO and ledger identities", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-freight");
      const { w, seed } = t;
      const originalFreightAccount = seed.freightAccount;
      if (originalFreightAccount === null) throw new Error("Expected original carrier account");
      const handover = await db.transaction(async (tx) => {
        const input = {
          sourceCompanyId: seed.erp,
          destinationCompanyId: seed.properties,
          accountId: originalFreightAccount,
        };
        const reviewed = await previewStatementHandoverTx(tx, input);
        return executeStatementHandoverTx(
          tx,
          { ...input, expectedDigest: reviewed.digest },
          { userId: w.userId, username: "test" }
        );
      });
      const credit = async () =>
        (
          await w.q<{ balance: string }>(
            "SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::numeric(20,2)::text balance FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.ledger_account_id=$2",
            [seed.properties, handover.successorAccountId]
          )
        )[0].balance;
      expect(await credit()).toBe("20.00");
      const { agent, switchTo } = await signInOwner(w, seed.properties);
      const url = "/api/intercompany-container-trading/linked-trades/" + t.tradeId;
      const body = {
        expectedVersion: await t.version(),
        requestKey: w.tag + "-migrated-carrier-increase",
        postingDate: getCompanyBusinessDate(null),
        reason: "Additional freight requested by owner",
        supplierAdjustmentReference: w.tag + "-new-fumigation",
        documentEvidence: "Owner confirms 27.24 USD new carrier fumigation charge",
        confirmedNewSupplierAdjustment: true,
        additionalCarrierFreight: true,
        lines: [{ lineLinkId: t.link.id, quantity: "1", rate: "80.00", itemName: "Bales" }],
        charges: {
          freight: "47.24",
          surcharge: "0.00",
          fumigation: "0.00",
          documentCharges: "0.00",
          discount: "0.00",
          otherCharges: "0.00",
        },
      };
      const amounts = () =>
        w.q(
          "SELECT p.id,p.freight,p.items_total,p.status,p.voucher_id FROM purchase_orders p JOIN intercompany_trades t ON p.id IN(t.original_supplier_po_id,t.destination_po_id) WHERE t.id=$1 ORDER BY p.id",
          [t.tradeId]
        );
      const before = await amounts();
      await w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        seed.properties,
      ]);
      await switchTo(seed.properties);
      expect((await agent.patch(url).send(body)).status).toBeGreaterThanOrEqual(400);
      await w.q("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        seed.properties,
      ]);
      await switchTo(seed.properties);
      const done = await agent.patch(url).send(body);
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ landedCost: "127.24", replayed: false });
      expect(await amounts()).toEqual(before.map((po) => ({ ...po, freight: "47.24" })));
      expect(await credit()).toBe("47.24");
      expect((await agent.patch(url).send(body)).body).toMatchObject({
        revisionId: done.body.revisionId,
        replayed: true,
      });
      await w.q("SET CONSTRAINTS ALL IMMEDIATE");
      await w.q("SET CONSTRAINTS ALL DEFERRED");
      expect(await credit()).toBe("47.24");
    });
  }, 120000);

  it("refuses a received historical PO, including from the source Owner", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "direct-git");
      const { w, seed } = t;
      const carrier = await w.ledger(seed.properties, "AL-SHARQI", "Liability");
      await t.receive();
      const { agent } = await signInOwner(w, seed.properties);
      const revisionBefore = await t.version();
      const res = await agent.patch("/api/intercompany-container-trading/linked-trades/" + t.tradeId).send({
        expectedVersion: revisionBefore,
        requestKey: w.tag + "-received-first-freight",
        postingDate: getCompanyBusinessDate(null),
        reason: "Verified first carrier freight submitted after receipt",
        supplierAdjustmentReference: w.tag + "-received-doc",
        documentEvidence: "Reviewed unpaid carrier amount; receipt must prevent application",
        confirmedNewSupplierAdjustment: true,
        lines: [{ lineLinkId: t.link.id, quantity: "1", rate: "100.00", itemName: "Bales" }],
        charges: {
          freight: "9029.89",
          surcharge: "0.00",
          fumigation: "0.00",
          documentCharges: "0.00",
          discount: "0.00",
          otherCharges: "0.00",
        },
        freightPayerChange: { creditor: { payer: "parent", accountId: carrier }, confirmedUnpaidFreight: true },
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(await t.version()).toBe(revisionBefore);
      expect(
        await w.q("SELECT amount FROM container_charges WHERE container_id=$1 AND charge_type='Freight'", [
          t.containerId,
        ])
      ).toEqual([]);
      expect(
        await w.q(
          "SELECT e.id FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.ledger_account_id=$2",
          [seed.properties, carrier]
        )
      ).toEqual([]);
    });
  }, 120000);
});
