import bcrypt from "bcryptjs";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

afterEach(() => vi.unstubAllEnvs());

describe("linked receipt correction through the signed-in ERP", () => {
  it.each(["correct-date", "suspend", "short-ledger", "short-ledger-hold", "suspend-charged-excel"])(
    "%s preserves the original posted receipt",
    (action) =>
      withRolledBackPool(async (client) => {
        vi.stubEnv("LINKED_RECEIPT_CORRECTION_ENABLED", undefined);
        const w = await createIntercompanyTradeWorld(client);
        const t = await w.trade("A");
        const locationId = await w.one(
          `INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Receipt Yard') RETURNING id`,
          [w.destinationCompanyId, w.tag + "Y"]
        );
        const inventoryAccountId = await w.one(
          `INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id`,
          [w.destinationCompanyId]
        );
        const original = "2026-06-20";
        const chargedExcel = action === "suspend-charged-excel";
        const hold = action === "suspend" || action === "short-ledger-hold" || chargedExcel;
        if (action.startsWith("short-ledger")) {
          await w.q(
            `INSERT INTO canonical_stock_movements
        (company_id,stock_item_id,location_id,quantity_delta,unit_cost,movement_kind,source_type,source_id,idempotency_key,occurred_at)
        VALUES ($1,$2,$3,-1,100,'issue','legacy-test','predecessor',$4,'2026-06-19T12:00:00Z')`,
            [w.destinationCompanyId, w.stockItemId, locationId, "predecessor-" + w.tag]
          );
        }
        const receipt = await receiveLinkedTrade(
          {
            tradeId: t.tradeId,
            expectedVersion: 1,
            requestKey: "linked-correction-original-" + w.tag,
            postingDate: original,
            locationId,
            inventoryAccountId,
            arrivalEvidence: "Gate pass 4411 signed",
            reason: "Container arrived",
            confirmPhysicalArrival: true,
            confirmNoAdditionalUnpostedCharges: true,
          },
          w.identity(w.destinationCompanyId)
        );
        if (chargedExcel) {
          // Fixture only: attach a posted local charge voucher to the immutable receipt (rolled back).
          const voucherId = await w.one(
            `INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,currency,source_module)
        VALUES($1,$2,'Journal',$3,50,'USD','INTERCOMPANY_CONTAINER') RETURNING id`,
            [w.destinationCompanyId, "LC-" + w.tag, original]
          );
          const dutiesAccountId = await w.one(
            `INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'DUTIES-PAYABLE','Duties payable','Liability') RETURNING id`,
            [w.destinationCompanyId]
          );
          await w.q(
            `INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,50,0),($1,$3,0,50)`,
            [voucherId, inventoryAccountId, dutiesAccountId]
          );
          await w.q(`SET LOCAL session_replication_role=replica`);
          await w.q(
            `UPDATE intercompany_destination_receipts SET local_charge_voucher_id=$1, local_charge_total=50 WHERE id=$2`,
            [voucherId, receipt.receiptId]
          );
          await w.q(`SET LOCAL session_replication_role=origin`);
        }
        const pass = "receipt-correction-test-pass";
        await w.q(`UPDATE users SET password=$1 WHERE id=$2`, [await bcrypt.hash(pass, 4), w.userId]);
        const [{ username }] = await w.q<{ username: string }>(`SELECT username FROM users WHERE id=$1`, [w.userId]);
        const agent = request.agent(await rolledBackApp());
        const login = await agent
          .post("/api/auth/login")
          .set("X-Forwarded-For", "10.77.29.50")
          .send({ username, password: pass });
        expect(login.status, login.text).toBe(200);
        const selected = await agent.post("/api/auth/set-company").send({ companyId: w.destinationCompanyId });
        expect(selected.status, selected.text).toBe(200);
        const path = `/api/offloads/-${receipt.receiptId}`;
        const key = "linked-correction-http-" + w.tag;
        const body = {
          clientRequestId: key,
          linkedReceipt: {
            action: hold ? "suspend" : action === "short-ledger" ? "correct-date" : action,
            expectedVersion: 1,
            expectedPostingDate: original,
            ...(!hold ? { postingDate: "2026-06-21" } : {}),
            reason: "Correct paper receipt date",
          },
        };
        const correction = await agent.post(path + "/toggle-optional").send(body);
        if (chargedExcel) {
          // An Excel-imported offload with capitalized local charges is corrected with its
          // payment vouchers together, never suspended on its own (#3825).
          expect(correction.status, correction.text).toBe(409);
          expect(correction.body.code).toBe("LINKED_RECEIPT_HOLD_STATE");
          expect(correction.body.message).toMatch(/capitalized local charges/);
          return;
        }
        if (action === "short-ledger") {
          expect(correction.status, correction.text).toBe(409);
          expect(correction.body.code).toBe("LINKED_RECEIPT_CANONICAL_BALANCE");
          expect(correction.body.message).toMatch(/0 available.*requires 1/);
          const receipts = await w.q(`SELECT id FROM intercompany_audit_events WHERE event_key=$1`, [
            `ic-linked-receipt-lifecycle:${receipt.receiptId}:2`,
          ]);
          expect(receipts).toEqual([]);
          return;
        }
        expect(correction.status, correction.text).toBe(200);
        expect(correction.body).toMatchObject(
          action === "correct-date"
            ? { state: "active", version: 2, postingDate: "2026-06-21" }
            : {
                state: "suspended",
                version: 2,
                postingDate: null,
                mode: "hold",
                heldPostingDate: original,
                stock: [],
                journals: [],
              }
        );
        const detail = await agent.get(path);
        expect(detail.status, detail.text).toBe(200);
        if (!hold) expect(detail.body.linkedReceiptCorrectionAvailable).toBe(true);
        expect(detail.body).toMatchObject(
          action === "correct-date"
            ? { offloadedAt: "2026-06-21", optional: false }
            : { optional: true, linkedReceiptHold: true }
        );
        const projected = await agent.get("/api/containers/active");
        expect(projected.status, projected.text).toBe(200);
        expect(projected.body.find((container: { id: number }) => container.id === t.containerId)?.status).toBe(
          action === "correct-date" ? "OFFLOADED" : "OTW"
        );
        const countDaybookOffloads = async (day: string) => {
          const response = await agent.get("/api/daybook").query({ startDate: day, endDate: day, page: 1, limit: 100 });
          expect(response.status, response.text).toBe(200);
          return response.body.items.filter(
            (row: { _type: string; data: { id: number } }) =>
              row._type === "offload" && row.data.id === -receipt.receiptId
          ).length;
        };
        const daybookOffload = async (day: string) => {
          const response = await agent.get("/api/daybook").query({ startDate: day, endDate: day, page: 1, limit: 100 });
          return response.body.items.find(
            (row: { _type: string; data: { id: number } }) =>
              row._type === "offload" && row.data.id === -receipt.receiptId
          )?.data;
        };
        // A held offload stays on its day in the Daybook, marked suspended.
        expect(await countDaybookOffloads(original)).toBe(hold ? 1 : 0);
        if (hold)
          expect(await daybookOffload(original)).toMatchObject({
            suspended: true,
            offloadedAt: expect.stringMatching(/^2026-06-20/),
          });
        expect(await countDaybookOffloads("2026-06-21")).toBe(action === "correct-date" ? 1 : 0);
        const replay = await agent.post(path + "/toggle-optional").send(body);
        expect(replay.status, replay.text).toBe(200);
        expect(replay.body.replayed).toBe(true);
        const [row] = await w.q<{ postingDate: string; events: number }>(
          `
      SELECT posting_date::text "postingDate",
        (SELECT count(*)::int FROM intercompany_audit_events WHERE event_key=$2) AS events
      FROM intercompany_destination_receipts WHERE id=$1`,
          [receipt.receiptId, `ic-linked-receipt-lifecycle:${receipt.receiptId}:2`]
        );
        expect(row).toEqual({ postingDate: original, events: 1 });
        if (hold) {
          // A hold changes no stock, canonical movement or voucher.
          const stockOf = () =>
            w.q(`SELECT quantity::text, total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2`, [
              w.destinationCompanyId,
              locationId,
            ]);
          const ledgerOf = () =>
            w.q(
              `SELECT
        (SELECT count(*)::int FROM canonical_stock_movements WHERE company_id=$1) AS movements,
        (SELECT count(*)::int FROM vouchers WHERE company_id=$1) AS vouchers`,
              [w.destinationCompanyId]
            );
          const before = await stockOf();
          expect(before).toEqual([{ quantity: "1.000", total_value: expect.any(String) }]);
          const ledgerBefore = await ledgerOf();
          const localOptional = () =>
            w.q<{ optional: boolean }>(
              `SELECT v.optional FROM vouchers v
        JOIN intercompany_destination_receipts r ON r.local_charge_voucher_id=v.id WHERE r.id=$1`,
              [receipt.receiptId]
            );
          expect(await localOptional()).toEqual([]);
          // Charged Excel offloads cannot be held (#3825), so these holds carry no local charge voucher.
          expect(correction.body.optionalVoucherIds ?? []).toHaveLength(0);
          const restore = await agent.post(path + "/toggle-optional").send({
            clientRequestId: key + "-restore",
            linkedReceipt: {
              action: "restore",
              expectedVersion: 2,
              expectedPostingDate: original,
              reason: "Confirm physical goods",
            },
          });
          expect(restore.status, restore.text).toBe(200);
          expect(restore.body).toMatchObject({
            state: "active",
            version: 3,
            optional: false,
            postingDate: original,
            mode: "hold",
          });
          expect(await stockOf()).toEqual(before);
          expect(await ledgerOf()).toEqual(ledgerBefore);
          expect(await localOptional()).toEqual([]);
          const restored = await agent.get(path);
          expect(restored.body).toMatchObject({ offloadedAt: restore.body.postingDate, optional: false });
          expect(await countDaybookOffloads(restore.body.postingDate)).toBe(1);
          expect(await daybookOffload(restore.body.postingDate)).toMatchObject({ suspended: false });
          // Holds can be repeated; each cycle still leaves stock untouched; no local charge voucher is involved.
          const again = await agent.post(path + "/toggle-optional").send({
            clientRequestId: key + "-again",
            linkedReceipt: {
              action: "suspend",
              expectedVersion: 3,
              expectedPostingDate: original,
              reason: "Hold again",
            },
          });
          expect(again.status, again.text).toBe(200);
          expect(again.body).toMatchObject({ state: "suspended", version: 4, optional: true });
          expect(await localOptional()).toEqual([]);
          const back = await agent.post(path + "/toggle-optional").send({
            clientRequestId: key + "-back",
            linkedReceipt: {
              action: "restore",
              expectedVersion: 4,
              expectedPostingDate: original,
              reason: "Release hold",
            },
          });
          expect(back.status, back.text).toBe(200);
          expect(back.body).toMatchObject({ state: "active", version: 5, postingDate: original, optional: false });
          expect(await localOptional()).toEqual([]);
          expect(await stockOf()).toEqual(before);
          expect(await ledgerOf()).toEqual(ledgerBefore);
        }
      }),
    60_000
  );
});
