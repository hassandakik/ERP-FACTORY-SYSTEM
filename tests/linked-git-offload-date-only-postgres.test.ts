import bcrypt from "bcryptjs";
import request from "supertest";
import { expect, it } from "vitest";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";

it(
  "moves only the effective offload date and original GIT journal date for a zero-COGS v2 receipt",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, { landed: "640.00", quantity: 14 });
      const t = await w.trade("A");
      const locationId = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Receipt Yard') RETURNING id",
        [w.destinationCompanyId, w.tag + "Y"]
      );
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      const oldDate = "2026-12-10";
      const newDate = "2026-12-06";
      const received = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "git-date-only-receipt-" + w.tag,
          postingDate: oldDate,
          locationId,
          inventoryAccountId,
          allowStockVariance: true,
          arrivalEvidence: "Original signed gate pass 4411",
          reason: "Container arrived",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        w.identity(w.destinationCompanyId)
      );
      const [original] = await w.q<{ receipt_voucher_id: number }>(
        "SELECT receipt_voucher_id FROM intercompany_destination_receipts WHERE id=$1",
        [received.receiptId]
      );
      const vid = original.receipt_voucher_id;
      expect(received.landedCost).toBe("640.00");
      expect(
        await w.q("SELECT sum(quantity)::text AS qty FROM inventory WHERE company_id=$1 AND location_id=$2", [
          w.destinationCompanyId,
          locationId,
        ])
      ).toEqual([{ qty: "14.000" }]);
      const readImmutable = () =>
        w.q(
          `SELECT
        (SELECT to_jsonb(r) FROM intercompany_destination_receipts r WHERE r.id=$2) receipt,
        (SELECT to_jsonb(v)-'voucher_date'-'effective_date'-'updated_by' FROM vouchers v WHERE v.id=$3) voucher,
        (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM voucher_entries e WHERE e.voucher_id=$3) entries,
        (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM inventory i WHERE i.company_id=$1) inventory,
        (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM canonical_stock_movements m WHERE m.company_id=$1) canonical,
        (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM inventory_value_movements m WHERE m.company_id=$1) movements,
        (SELECT count(*)::int FROM vouchers v WHERE v.company_id=$1) voucher_count,
        (SELECT count(*)::int FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id WHERE v.company_id=$1) sales_count`,
          [w.destinationCompanyId, received.receiptId, vid]
        );
      const before = await readImmutable();
      await w.q("SAVEPOINT reject_generic_git_date");
      await expect(
        w.q("UPDATE vouchers SET voucher_date=$1,effective_date=$1 WHERE id=$2", [newDate, vid])
      ).rejects.toThrow(/immutable/);
      await w.q("ROLLBACK TO SAVEPOINT reject_generic_git_date");
      expect(await readImmutable()).toEqual(before);

      const pass = "git-receipt-date-test-pass";
      await w.q("UPDATE users SET password=$1 WHERE id=$2", [await bcrypt.hash(pass, 4), w.userId]);
      const [{ username }] = await w.q<{ username: string }>("SELECT username FROM users WHERE id=$1", [w.userId]);
      const agent = request.agent(await rolledBackApp());
      const login = await agent
        .post("/api/auth/login")
        .set("X-Forwarded-For", "10.77.29.76")
        .send({ username, password: pass });
      expect(login.status, login.text).toBe(200);
      const company = await agent.post("/api/auth/set-company").send({ companyId: w.destinationCompanyId });
      expect(company.status, company.text).toBe(200);

      const path = `/api/offloads/-${received.receiptId}`;
      const pre = await agent.get(path);
      expect(pre.status, pre.text).toBe(200);
      const activeContainer = async () => {
        const out = await agent.get("/api/containers/active");
        expect(out.status, out.text).toBe(200);
        return out.body.find((row: { id: number }) => row.id === t.containerId);
      };
      expect(await activeContainer()).toMatchObject({ status: "OFFLOADED", offloadDate: oldDate });
      expect(pre.body).toMatchObject({
        offloadedAt: oldDate,
        linkedReceiptGitDateOnlyAvailable: true,
        linkedReceiptCorrectionAvailable: false,
      });
      const body = {
        clientRequestId: "git-receipt-date-change-" + w.tag,
        linkedReceipt: {
          action: "correct-date",
          expectedVersion: 1,
          expectedPostingDate: oldDate,
          postingDate: newDate,
          reason: "Verified original gate pass date",
        },
      };
      const crossMonth = await agent.post(path + "/toggle-optional").send({
        ...body,
        clientRequestId: body.clientRequestId + "-cross-month",
        linkedReceipt: { ...body.linkedReceipt, postingDate: "2026-11-16" },
      });
      expect(crossMonth.status, crossMonth.text).toBe(409);
      expect(await readImmutable()).toEqual(before);
      const stale = await agent.post(path + "/toggle-optional").send({
        ...body,
        clientRequestId: body.clientRequestId + "-stale",
        linkedReceipt: { ...body.linkedReceipt, expectedVersion: 2 },
      });
      expect(stale.status, stale.text).toBe(409);
      const changed = await agent.post(path + "/toggle-optional").send(body);
      expect(changed.status, changed.text).toBe(200);
      expect(changed.body).toMatchObject({
        state: "active",
        version: 2,
        postingDate: newDate,
        mode: "git-v2-date-only",
        voucherIds: [vid],
      });
      const after = await agent.get(path);
      expect(after.status, after.text).toBe(200);
      expect(await activeContainer()).toMatchObject({ status: "OFFLOADED", offloadDate: newDate });
      expect(after.body).toMatchObject({
        offloadedAt: newDate,
        linkedReceiptGitDateOnlyAvailable: false,
        linkedReceiptHoldAvailable: false,
        optional: false,
      });
      expect(await w.q("SELECT voucher_date::text, effective_date::text FROM vouchers WHERE id=$1", [vid])).toEqual([
        { voucher_date: newDate, effective_date: newDate },
      ]);
      const fetchDay = async (date: string) => {
        const daybook = await agent.get("/api/daybook").query({ startDate: date, endDate: date, page: 1, limit: 100 });
        expect(daybook.status, daybook.text).toBe(200);
        return daybook.body.items as {
          _type: string;
          data: { id: number; receiptJournalId?: number; offloadedAt?: string };
        }[];
      };
      const posted = await fetchDay(newDate);
      const receiptRows = posted.filter((row) => row._type === "offload" && row.data.id === -received.receiptId);
      expect(receiptRows).toHaveLength(1);
      expect(receiptRows[0]?.data).toMatchObject({ receiptJournalId: vid, offloadedAt: newDate });
      expect(posted.some((row) => row._type === "voucher" && row.data.id === vid)).toBe(false);
      const former = await fetchDay(oldDate);
      expect(former.some((row) => row._type === "offload" && row.data.id === -received.receiptId)).toBe(false);
      expect(former.some((row) => row._type === "voucher" && row.data.id === vid)).toBe(false);
      const replay = await agent.post(path + "/toggle-optional").send(body);
      expect(replay.status, replay.text).toBe(200);
      expect(replay.body.replayed).toBe(true);
      const suspend = await agent.post(path + "/toggle-optional").send({
        clientRequestId: body.clientRequestId + "-suspend",
        linkedReceipt: {
          action: "suspend",
          expectedVersion: 2,
          expectedPostingDate: newDate,
          reason: "Do not permit hold reroute",
        },
      });
      expect(suspend.status, suspend.text).toBe(409);
      expect(await readImmutable()).toEqual(before);
    }),
  60_000
);
