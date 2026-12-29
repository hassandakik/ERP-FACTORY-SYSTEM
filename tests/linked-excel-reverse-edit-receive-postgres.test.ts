import { readPostedStockMovements } from "../server/services/inventory-movement/readPostedStockMovements";
import bcrypt from "bcryptjs";
import request from "supertest";
import { expect, it } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { editLinkedTrade } from "../server/services/intercompany/tradeSync";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

it(
  "reverses an uncharged zero-variance Excel receipt after a status-only hold, edits paired quantities, and re-receives exactly once",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, {
        landed: "100.00",
        quantity: 4,
        separateSourceStock: true,
      });
      const t = await w.trade();
      await t.audit();
      const companyId = w.destinationCompanyId;
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        companyId,
        w.tag,
      ]);
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [companyId]
      );
      const day = "2026-12-10";
      const identity = w.identity(companyId);
      const receive = {
        tradeId: t.tradeId,
        expectedVersion: 1,
        requestKey: "excel-receive-" + w.tag,
        postingDate: day,
        locationId,
        inventoryAccountId,
        allowStockVariance: true,
        arrivalEvidence: "Confirmed arrival gate pass",
        reason: "Receive confirmed purchase",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
      };
      const original = await receiveLinkedTrade(receive, identity);
      const movements = (location: number | null) =>
        readPostedStockMovements({
          companyId,
          stockItemId: w.stockItemId,
          locationId: location,
          fromDate: day,
          toDate: day,
          toDateExclusive: false,
        });
      expect(await movements(locationId)).toMatchObject([{ inwardQty: 4, inwardValue: 100 }]);
      const stock = () =>
        w.q("SELECT quantity::text,total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2", [
          companyId,
          locationId,
        ]);
      expect(await stock()).toEqual([{ quantity: "4.000", total_value: "100.00" }]);
      const password = "excel-pristine-reversal-test";
      const [{ username }] = await w.q<{ username: string }>(
        "UPDATE users SET password=$1 WHERE id=$2 RETURNING username",
        [await bcrypt.hash(password, 4), w.userId]
      );
      const browser = request.agent(await rolledBackApp());
      expect(
        (await browser.post("/api/auth/login").set("X-Forwarded-For", "10.77.29.97").send({ username, password }))
          .status
      ).toBe(200);
      expect((await browser.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
      const path = `/api/offloads/-${original.receiptId}`;
      const action = (name: "suspend" | "restore" | "reverse", version: number) => ({
        clientRequestId: `excel-${name}-${w.tag}`,
        linkedReceipt: {
          action: name,
          expectedVersion: version,
          expectedPostingDate: day,
          ...(name === "reverse" ? { confirmedErroneousCharges: true } : {}),
          reason: "Correct supplier-confirmed goods",
        },
      });
      const suspended = await browser.post(path + "/toggle-optional").send(action("suspend", 1));
      expect(suspended.status, suspended.text).toBe(200);
      const restored = await browser.post(path + "/toggle-optional").send(action("restore", 2));
      expect(restored.status, restored.text).toBe(200);
      expect(await stock()).toEqual([{ quantity: "4.000", total_value: "100.00" }]);
      const before = await browser.get(path);
      expect(before.status, before.text).toBe(200);
      expect(before.body.linkedReceiptReverseAvailable).toBe(true);
      const originalPurchaseVouchers = () =>
        w.q("SELECT to_jsonb(v) AS voucher FROM vouchers v WHERE v.id=ANY($1::int[]) ORDER BY v.id", [
          Object.values(t.vouchers),
        ]);
      const originalVouchers = await originalPurchaseVouchers();
      const initialVoucher = await w.q<{ id: number }>(
        "SELECT receipt_voucher_id AS id FROM intercompany_destination_receipts WHERE id=$1",
        [original.receiptId]
      );
      const originalJournalEntries = await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [
        initialVoucher[0].id,
      ]);
      const stale = await browser
        .post(path + "/toggle-optional")
        .send({ ...action("reverse", 2), clientRequestId: "excel-stale-" + w.tag });
      expect(stale.status).toBe(409);
      // A later legacy inventory modification must block compensation; use a disposable
      // savepoint to prove the refusal without changing the pristine success fixture.
      await client.query("SAVEPOINT after_receipt");
      await w.q("UPDATE inventory SET last_updated=now()+interval '1 second' WHERE company_id=$1 AND location_id=$2", [
        companyId,
        locationId,
      ]);
      const later = await browser
        .post(path + "/toggle-optional")
        .send({ ...action("reverse", 3), clientRequestId: "excel-later-" + w.tag });
      expect(later.status).toBeGreaterThanOrEqual(400);
      expect(await stock()).toEqual([{ quantity: "4.000", total_value: "100.00" }]);
      expect(
        await w.q("SELECT id FROM intercompany_audit_events WHERE event_key=$1", [
          "ic-linked-receipt-reversed:" + original.receiptId,
        ])
      ).toEqual([]);
      await client.query("ROLLBACK TO SAVEPOINT after_receipt");
      const reverse = await browser.post(path + "/toggle-optional").send(action("reverse", 3));
      expect(reverse.status, reverse.text).toBe(200);
      expect(reverse.body).toMatchObject({ reversed: true });
      expect(await stock()).toEqual([{ quantity: "0.000", total_value: "0.00" }]);
      expect(await movements(locationId)).toEqual([]);
      const retry = await browser.post(path + "/toggle-optional").send(action("reverse", 3));
      expect(retry.status, retry.text).toBe(200);
      expect(retry.body.replayed).toBe(true);
      const [reversal] = await w.q<{ id: number }>(
        "SELECT (payload->>'receiptReversalVoucherId')::int AS id FROM intercompany_audit_events WHERE event_key=$1",
        ["ic-linked-receipt-reversed:" + original.receiptId]
      );
      expect(
        await w.q(
          "SELECT ledger_account_id, sum(debit_amount)::text AS dr, sum(credit_amount)::text AS cr FROM voucher_entries WHERE voucher_id IN ($1,$2) GROUP BY ledger_account_id ORDER BY ledger_account_id",
          [initialVoucher[0].id, reversal.id]
        )
      ).toEqual(
        expect.arrayContaining([
          { ledger_account_id: inventoryAccountId, dr: "100.00", cr: "100.00" },
          { ledger_account_id: w.accounts.destinationGitAccountId, dr: "100.00", cr: "100.00" },
        ])
      );
      const revised = await editLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "excel-edit-" + w.tag,
          postingDate: day,
          reason: "Correct quantity on supplier invoice",
          lines: [{ lineLinkId: t.lineLinkId, itemName: "Bales", quantity: "3", rate: "25" }],
        },
        identity
      );
      expect(revised.landedCost).toBe("75.00");
      const updated = await receiveLinkedTrade(
        { ...receive, expectedVersion: revised.version, requestKey: "excel-rereceive-" + w.tag },
        identity
      );
      expect(updated.receiptId).not.toBe(original.receiptId);
      for (const location of [locationId, null]) {
        expect(await movements(location)).toMatchObject([
          { vchType: "Container Offload", inwardQty: 3, inwardValue: 75, outwardQty: 0 },
        ]);
      }
      expect(updated.landedCost).toBe("75.00");
      expect(await stock()).toEqual([{ quantity: "3.000", total_value: "75.00" }]);
      expect(await originalPurchaseVouchers()).toEqual(originalVouchers);
      expect(
        await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [initialVoucher[0].id])
      ).toEqual(originalJournalEntries);
      expect(
        await w.q(
          "SELECT sum(quantity_delta)::text qty,sum(value_delta)::text value FROM inventory_value_movements WHERE company_id=$1 AND location_id=$2",
          [companyId, locationId]
        )
      ).toEqual([{ qty: "3.000", value: "75.00" }]);
      expect(
        await w.q("SELECT id FROM vouchers WHERE company_id IN ($1,$2) AND voucher_type='Payment'", [
          companyId,
          w.sourceCompanyId,
        ])
      ).toEqual([]);
      expect(
        await w.q(
          "SELECT count(*)::int AS count FROM intercompany_destination_receipts WHERE trade_id=$1 AND public.ic_linked_receipt_is_active(id)",
          [t.tradeId]
        )
      ).toEqual([{ count: 1 }]);
      expect(
        await w.q("SELECT quantity::text,line_total::text FROM po_line_items WHERE id IN ($1,$2) ORDER BY id", [
          t.sourceLineId,
          t.destinationLineId,
        ])
      ).toEqual([
        { quantity: "3.000", line_total: "75.00" },
        { quantity: "3.000", line_total: "75.00" },
      ]);
    }),
  60_000
);
