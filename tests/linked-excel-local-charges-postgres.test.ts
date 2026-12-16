import bcrypt from "bcryptjs";
import request from "supertest";
import { expect, it } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { getGlobalDaybookFeed } from "../server/routes/global/globalDaybookFeed";
import { withRolledBackPool } from "./helpers/routedPoolClient";

it(
  "posts destination-only duties, transport and extra charges on a confirmed Excel receipt",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, { landed: "225.00", quantity: 4 });
      const trade = await w.trade();
      const companyId = w.destinationCompanyId;
      const warehouse = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        companyId,
        w.tag,
      ]);
      const ledger = (code: string, type: string) =>
        w.one(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,$2::varchar,$2::text,$3) RETURNING id",
          [companyId, code, type]
        );
      const inventory = await ledger("INVENTORY", "Asset");
      const cash = await ledger("LOCAL-CASH", "Cash");
      const agent = await ledger("LOCAL-AGENT", "Liability");
      await w.q("UPDATE containers SET agent='LOCAL-AGENT', duty_fee=11, number_plate='T791FIX' WHERE id=$1", [
        trade.containerId,
      ]);
      await w.q(
        "INSERT INTO agent_declarant_mappings(agent_name, company_id, ledger_account_id) VALUES ('LOCAL-AGENT',$1,$2)",
        [companyId, agent]
      );
      const password = "excel-offload-local-test-pass";
      const [{ username }] = await w.q<{ username: string }>(
        "UPDATE users SET password=$1 WHERE id=$2 RETURNING username",
        [await bcrypt.hash(password, 4), w.userId]
      );
      const browser = request.agent(await rolledBackApp());
      const login = await browser
        .post("/api/auth/login")
        .set("X-Forwarded-For", "10.77.29.91")
        .send({ username, password });
      expect(login.status, login.text).toBe(200);
      const switched = await browser.post("/api/auth/set-company").send({ companyId });
      expect(switched.status, switched.text).toBe(200);
      const url = `/api/intercompany-container-trading/lifecycle/${trade.tradeId}/receive`;
      const input = {
        expectedVersion: 1,
        requestKey: "excel-local-charges-" + w.tag,
        postingDate: "2026-12-10",
        locationId: warehouse,
        inventoryAccountId: inventory,
        arrivalEvidence: "Warehouse gate pass 759",
        reason: "Receive in destination depot",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        allowStockVariance: true,
        localCharges: [
          { kind: "duties", description: "Duties", amount: "10.00", creditAccountId: agent },
          { kind: "transport", description: "Transport fees", amount: "5.00", creditAccountId: cash },
          { kind: "additional", description: "Handling", amount: "2.75", creditAccountId: cash },
        ],
      };
      const originalPurchases = () =>
        w.q(
          "SELECT to_jsonb(p) AS purchase,to_jsonb(v) AS voucher FROM purchase_orders p JOIN vouchers v ON v.id=p.voucher_id WHERE p.id IN ($1,$2) ORDER BY p.id",
          [trade.sourcePoId, trade.destinationPoId]
        );
      const before = await originalPurchases();
      const nonLocal = await browser.post(url).send({
        ...input,
        requestKey: input.requestKey + "-bad-credit",
        localCharges: [
          ...input.localCharges.slice(0, 2),
          { ...input.localCharges[2], creditAccountId: w.accounts.sourceReceivableAccountId },
        ],
      });
      expect(nonLocal.status).toBeGreaterThanOrEqual(400);
      expect(
        await w.q("SELECT id FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=$1", [trade.tradeId])
      ).toEqual([]);
      expect(
        await w.q("SELECT id FROM inventory WHERE company_id=$1 AND location_id=$2", [companyId, warehouse])
      ).toEqual([]);
      const receive = await browser.post(url).send(input);
      expect(receive.status, receive.text).toBe(201);
      expect(receive.body).toMatchObject({ landedCost: "225.00", localChargeTotal: "17.75", inventoryValue: "242.75" });
      const receipts = await w.q(
        "SELECT r.landed_cost::text,v.total_amount::text AS git_journal FROM intercompany_destination_receipts r JOIN vouchers v ON v.id=r.receipt_voucher_id WHERE r.trade_id=$1",
        [trade.tradeId]
      );
      expect(receipts).toEqual([{ landed_cost: "225.00", git_journal: "225.00" }]);
      const charges = await w.q(
        `SELECT c.kind,c.amount::text, v.company_id, v.voucher_type,
        (SELECT e.ledger_account_id FROM voucher_entries e WHERE e.voucher_id=v.id AND e.debit_amount>0) AS debit,
        (SELECT e.ledger_account_id FROM voucher_entries e WHERE e.voucher_id=v.id AND e.credit_amount>0) AS credit
      FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id WHERE c.trade_id=$1 ORDER BY c.position`,
        [trade.tradeId]
      );
      expect(charges).toEqual([
        {
          kind: "duties",
          amount: "10.00",
          company_id: companyId,
          voucher_type: "Payment",
          debit: inventory,
          credit: agent,
        },
        {
          kind: "transport",
          amount: "5.00",
          company_id: companyId,
          voucher_type: "Payment",
          debit: inventory,
          credit: cash,
        },
        {
          kind: "additional",
          amount: "2.75",
          company_id: companyId,
          voucher_type: "Payment",
          debit: inventory,
          credit: cash,
        },
      ]);
      expect(
        await w.q("SELECT quantity::text,total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2", [
          companyId,
          warehouse,
        ])
      ).toEqual([{ quantity: "4.000", total_value: "242.75" }]);
      expect(await originalPurchases()).toEqual(before);
      // The physical row remains OTW at its owner, but the destination's
      // posted duty is now a due offload. Use the actual $10 credit, not $11.
      const report = await browser.get("/api/git/agent-duty-summary");
      expect(report.status, report.text).toBe(200);
      expect(report.body.agents).toContainEqual(
        expect.objectContaining({
          agentName: "LOCAL-AGENT",
          ledgerBalance: -10,
          offloadedDutyTotal: 10,
          openBalance: 10,
          activePreviewRows: [],
          openRows: [
            expect.objectContaining({
              id: trade.containerId,
              companyId,
              offloadDate: input.postingDate,
              dutyFee: 10,
              remainingAmount: 10,
              allocationStatus: "Open",
            }),
          ],
        })
      );
      const all = await browser.get("/api/git/agent-duty-summary").query({ allCompanies: "true" });
      expect(all.status, all.text).toBe(200);
      const due = all.body.companies.flatMap(
        (section: { companyId: number; agents: Array<{ openRows: Array<{ id: number }> }> }) =>
          section.agents.flatMap((summary) =>
            summary.openRows.filter((row) => row.id === trade.containerId).map(() => section.companyId)
          )
      );
      expect(due).toEqual([companyId]);
      const retry = await browser.post(url).send(input);
      expect(retry.status, retry.text).toBe(201);
      expect(retry.body).toMatchObject({ receiptId: receive.body.receiptId, replayed: true });
      const offload = await browser.get(`/api/offloads/-${receive.body.receiptId}`);
      expect(offload.status, offload.text).toBe(200);
      const journalId = await w.one(
        "SELECT receipt_voucher_id AS id FROM intercompany_destination_receipts WHERE id=$1",
        [receive.body.receiptId]
      );
      expect(offload.body).toMatchObject({ linkedReceiptHoldAvailable: false, receiptJournalId: journalId });
      await verifyDaybookReceiptGrouping(browser, companyId, input.postingDate, journalId, receive.body.receiptId);
      const hold = await browser.post(`/api/offloads/-${receive.body.receiptId}/toggle-optional`).send({
        clientRequestId: input.requestKey + "-suspend",
        linkedReceipt: {
          action: "suspend",
          expectedVersion: 1,
          expectedPostingDate: input.postingDate,
          reason: "Do not detach payments from capitalized stock",
        },
      });
      expect(hold.status, hold.text).toBe(409);
      expect(
        await w.q("SELECT count(*)::int AS n FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=$1", [
          trade.tradeId,
        ])
      ).toEqual([{ n: 3 }]);
    }),
  60_000
);

async function verifyDaybookReceiptGrouping(
  browser: ReturnType<typeof request.agent>,
  companyId: number,
  date: string,
  journalId: number,
  receiptId: number
) {
  const range = { startDate: date, endDate: date };
  const daybook = await browser.get("/api/daybook").query(range);
  expect(daybook.status, daybook.text).toBe(200);
  expect(daybook.body.items).toContainEqual(
    expect.objectContaining({
      _type: "offload",
      data: expect.objectContaining({ id: -receiptId, receiptJournalId: journalId }),
    })
  );
  expect(daybook.body.items).not.toContainEqual(
    expect.objectContaining({
      _type: "voucher",
      data: expect.objectContaining({ id: journalId }),
    })
  );
  expect(
    daybook.body.items.filter((row: { data: { voucherType?: string } }) => row.data.voucherType === "Payment")
  ).toHaveLength(3);

  const all = await getGlobalDaybookFeed({ ...range, targetCompanyIds: [companyId], page: 1, limit: 50 });
  expect(all.vouchers).toContainEqual(expect.objectContaining({ entryType: "offload", offloadId: -receiptId }));
  expect(all.vouchers).not.toContainEqual(expect.objectContaining({ entryType: "voucher", id: journalId }));
  expect(all.summary[0]).toMatchObject({ totalDebits: "242.75", totalCredits: "242.75" });

  const explicit = await browser.get("/api/daybook").query({ ...range, voucherType: "Journal" });
  expect(explicit.body.items).toContainEqual(
    expect.objectContaining({
      _type: "voucher",
      data: expect.objectContaining({ id: journalId }),
    })
  );
  const journal = await browser.get(`/api/vouchers/${journalId}/view-entries`);
  expect(journal.status, journal.text).toBe(200);
  expect(journal.body).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ debitAmount: "225.00" }),
      expect.objectContaining({ creditAmount: "225.00" }),
    ])
  );
}
