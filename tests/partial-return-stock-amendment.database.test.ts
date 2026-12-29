import { expect, it } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { returnLinkedReceiptPart } from "../server/services/intercompany/linkedReceiptPartialReturn";
import { previewPartialReturnReceiptAmendment } from "../server/services/intercompany/previewPartialReturnReceiptAmendment";
import { replayPeriodicPartialReturnStockTx } from "../server/services/intercompany/partialReturnAmendmentStockTx";
import { withTradeScope } from "../server/services/intercompany/tradeSyncLoadTradeTx";
import { createDatabaseStockMovementAdapter } from "../server/services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../server/services/inventory/stockMovementIntegrityService";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { db } from "../server/db";
import { adjustInventory } from "../server/inventoryHelper";
import { salesItems } from "@shared/schema";
import { calculateHistoricalLocationInventory } from "../server/services/helpers/calculateHistoricalLocationInventory";

it(
  "replays five returned bales and a periodic sale using exact opening stock and immutable movements",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, {
        landed: "200.00",
        quantity: 8,
        separateSourceStock: true,
      });
      const t = await w.trade();
      await t.audit({ technicalProfitNetting: true });
      const actor = w.identity(w.destinationCompanyId);
      const day = "2026-12-10",
        companyId = w.destinationCompanyId,
        stockItemId = w.stockItemId;
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        companyId,
        w.tag,
      ]);
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [companyId]
      );
      const cashId = await w.ledger(companyId, "CASH", "Asset");
      const revenueId = await w.ledger(companyId, "REVENUE", "Income");
      const scoped = <T>(work: () => Promise<T>) => withTradeScope(actor, [w.sourceCompanyId, companyId], work);
      await scoped(() =>
        db.transaction(async (tx) => {
          await adjustInventory(tx, locationId, stockItemId, 1, companyId, undefined, "Opening stock", undefined, {
            incomingValue: "50.00",
          });
          await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId,
              kind: "receipt",
              quantity: "1",
              unitCost: "50",
              toLocationId: locationId,
              occurredAt: "2026-12-09T12:00:00Z",
              source: { sourceType: "opening-stock", sourceId: w.tag, idempotencyKey: "opening-" + w.tag },
            },
            createDatabaseStockMovementAdapter()
          );
        })
      );
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "receipt-" + w.tag,
          postingDate: day,
          locationId,
          inventoryAccountId,
          allowStockVariance: true,
          arrivalEvidence: "Verified arrival",
          reason: "Receive invoice for periodic stock amendment",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        actor
      );
      const sale = await scoped(() =>
        db.transaction(async (tx) => {
          const posted = await postErpVoucherTx(tx, {
            companyId,
            voucherType: "Sales",
            voucherDate: day,
            locationId,
            currency: "USD",
            description: "Periodic POS sale",
            sourceModule: "pos",
            source: { type: "pos-sale", id: w.tag },
            lines: [
              { ledgerAccountId: cashId, debit: "60.00" },
              { ledgerAccountId: revenueId, credit: "60.00" },
            ],
            actor: { userId: w.userId },
          });
          const result = await adjustInventory(
            tx,
            locationId,
            stockItemId,
            -1,
            companyId,
            undefined,
            "POS Sale",
            posted.voucher.id
          );
          expect(Number(result.valueDelta)).toBe(-27.78);
          await tx.insert(salesItems).values({
            voucherId: posted.voucher.id,
            stockItemId,
            quantity: "1",
            sellingPrice: "60",
            costPrice: "27.78",
            totalSales: "60",
            totalCost: "27.78",
            valueMoved: "27.78",
            profit: "32.22",
          });
          await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId,
              kind: "issue",
              quantity: "1",
              unitCost: "27.78",
              fromLocationId: locationId,
              occurredAt: day + "T14:00:00Z",
              source: { sourceType: "pos-sale", sourceId: String(posted.voucher.id), idempotencyKey: "sale-" + w.tag },
            },
            createDatabaseStockMovementAdapter()
          );
          return posted.voucher.id;
        })
      );
      const [{ id: receiptItemId }] = await w.q<{ id: number }>(
        "SELECT id FROM intercompany_destination_receipt_items WHERE receipt_id=$1",
        [receipt.receiptId]
      );
      const returned = await returnLinkedReceiptPart(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "return-" + w.tag,
          postingDate: "2026-12-11",
          reason: "Return five identified bales",
          partialReturn: {
            receiptId: receipt.receiptId,
            documentCharges: "0.00",
            documentReference: "RETURN-5",
            confirmed: true,
            rows: [
              {
                receiptItemId: Number(receiptItemId),
                quantity: "5",
                reference: "REF101, REF102, REF103, REF104, REF105",
              },
            ],
          },
        },
        actor
      );
      await client.query("SET CONSTRAINTS ic_partial_return_commit IMMEDIATE");
      const input = { tradeId: t.tradeId, receiptId: receipt.receiptId, expectedVersion: returned.version };
      const diagnostic = await previewPartialReturnReceiptAmendment(input, actor);
      const ctx = { amendmentId: 1, actorUserId: w.userId, companyId, locationId, diagnostic };
      const stock = () => w.q("SELECT * FROM inventory WHERE location_id=$1", [locationId]);
      const sales = () => w.q("SELECT * FROM sales_items WHERE voucher_id=$1", [sale]);
      const journals = () =>
        w.q("SELECT * FROM vouchers WHERE company_id=ANY($1::int[]) ORDER BY id", [[companyId, w.sourceCompanyId]]);
      const before = { stock: await stock(), sales: await sales(), journals: await journals() };
      await expect(
        scoped(() =>
          db.transaction(async (tx) => {
            await replayPeriodicPartialReturnStockTx(tx, ctx);
            throw Error("test forced rollback");
          })
        )
      ).rejects.toThrow("test forced rollback");
      expect(await stock()).toEqual(before.stock);
      expect(await sales()).toEqual(before.sales);
      expect(await journals()).toEqual(before.journals);
      const result = await scoped(() => db.transaction((tx) => replayPeriodicPartialReturnStockTx(tx, ctx)));
      expect(result.results).toHaveLength(1);
      expect((await stock())[0]).toMatchObject({ quantity: "3.000", total_value: "93.75", average_rate: "31.2500000" });
      expect((await sales())[0]).toMatchObject({
        quantity: "1.000",
        total_sales: "60.00",
        total_cost: "31.25",
        profit: "28.75",
      });
      expect(await journals()).toEqual(before.journals);
      // Actual receipt v2 already has dated original evidence. Backward inventory
      // must cancel that exact dated row as well as the later return.
      const asOf = async (date: string) =>
        scoped(() =>
          db.transaction(async (tx) =>
            (await calculateHistoricalLocationInventory(locationId, companyId, date, tx)).find(
              (row) => row.stockItemId === stockItemId
            )
          )
        );
      const opening = await asOf("2026-12-09");
      expect(Number(opening?.quantity)).toBe(1);
      expect(Number(opening?.totalValue)).toBe(50);
      const revisedDay = await asOf(day);
      expect(Number(revisedDay?.quantity)).toBe(3);
      expect(Number(revisedDay?.totalValue)).toBe(93.75);
      await expect(scoped(() => db.transaction((tx) => replayPeriodicPartialReturnStockTx(tx, ctx)))).rejects.toThrow();
    }),
  60000
);
