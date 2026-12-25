/** Linked trades on the database: a changed container, account or receipt stops the posting. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { checkChosenPos } from "../server/services/intercompany/accessiblePaymentPair";
import { confirmSharedCharge } from "../server/services/intercompany/confirmSharedCharge";
import { parseIntercompanyWorkbook } from "../server/services/intercompany/container-trading-workbook/containerTradingWorkbook";
import { withLinkedPurchaseNarrations } from "../server/services/intercompany/daybookLinkedPurchaseNarration";
import { freightCreditorChoices } from "../server/services/intercompany/historicalFreightReallocation";
import { clearingPair } from "../server/services/intercompany/payment-core/applySupplierTransferRehearsalTx";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertStillUnreceived } from "../server/services/intercompany/payment-core/historicalOtwContainerGuards";
import { assertBaselineOtwPoTx } from "../server/services/intercompany/payment-core/historicalOtwRowChecks";
import { moveOtwContainerTx } from "../server/services/intercompany/payment-core/historicalOtwRowWrites";
import { captureProtectedContainerHistory } from "../server/services/intercompany/payment-core/protectedContainerHistory";
import { resolvePurchaseOrderDestination } from "../server/services/intercompany/purchaseOrderDestination";
import { removeRetiredPaymentFromDaybook } from "../server/services/intercompany/removeRetiredDaybookPayment";
import { assertSharedFreightCreditorTx } from "../server/services/intercompany/sharedFreightCreditor";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rowInserter } from "./helpers/insertRow";
import { refusal } from "./helpers/money99aReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { workbookFile } from "./helpers/workbookFile";

afterEach(() => vi.unstubAllEnvs());

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);

describe("a container on its way", () => {
  it("is moved only while its purchase, documents and tracking are as reviewed", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const insert = rowInserter(w.one);
      const companyId = w.sourceCompanyId;
      const container = (number: string, status = "OTW") =>
        insert("containers", {
          ...{ company_id: companyId, container_number: `${w.tag}${number}`, import_date: "2026-06-01" },
          ...{ supplier_id: w.externalSupplierId, status, items_total: 1, charges_total: 0, grand_total: 1 },
        });
      const purchase = (container_id: number) =>
        insert("purchase_orders", {
          ...{
            company_id: companyId,
            container_id,
            supplier_id: w.externalSupplierId,
            po_number: `${w.tag}${container_id}`,
          },
          ...{ items_total: 1, currency: "USD", status: "Open" },
        });
      const check = (containerId: number, po: number) =>
        refusal(w, null, () => inTx((tx) => assertStillUnreceived(tx, containerId, companyId, po)));
      const open = await container("X");
      const po = await purchase(open);
      expect(await check(open, po)).toBe("accepted");
      expect(await check(await container("Y", "Offloaded"), po)).toBe("Original physical container changed");
      expect(await check(open, po + 1)).toBe("Original PO grouping changed");
      const file = [
        `INSERT INTO container_documents(company_id,container_id,doc_type_id,file_name,storage_key) VALUES ($1,$2,1,'bl.pdf','k')`,
        [companyId, open],
      ] as [string, unknown[]];
      expect(await refusal(w, file, () => inTx((tx) => assertStillUnreceived(tx, open, companyId, po)))).toBe(
        "Container acquired new receipt, sale, attachment or trade evidence"
      );

      const baseline = {
        data: { documents: { pos: [{ id: po }], lines: [], entries: [], voucherRows: [] as object[] } },
      };
      const row = { containerId: open, originalPoIds: [po] } as object;
      const context = (tx: DbTransaction) =>
        ({ tx, baseline }) as object as Parameters<typeof assertBaselineOtwPoTx>[0];
      const old = await inTx((tx) => assertStillUnreceived(tx, open, companyId, po));
      await expect(
        inTx((tx) => assertBaselineOtwPoTx(context(tx), row as Parameters<typeof assertBaselineOtwPoTx>[1], companyId))
      ).rejects.toThrow("Original PO or lines changed since baseline");
      type Move = Parameters<typeof moveOtwContainerTx>;
      const owner = { properties: companyId, targetSupplierId: w.externalSupplierId };
      const move = (physical: object) =>
        inTx((tx) => moveOtwContainerTx(tx, row as Move[1], { ...old, physical } as Move[2], owner));
      await move(old.physical);
      await expect(move({ ...old.physical, grandTotal: "2.00" })).rejects.toThrow(
        "Container tracking or original operational evidence changed"
      );
      baseline.data.documents.voucherRows.push({ id: trade.vouchers.sale, companyId, totalAmount: "1.00" });
      await expect(
        inTx((tx) =>
          assertOriginalVoucherEvidence(tx, baseline as object as Parameters<typeof assertOriginalVoucherEvidence>[1], [
            companyId,
          ])
        )
      ).rejects.toThrow(`Original voucher headers or entries changed in company #${companyId}`);
      await expect(inTx((tx) => captureProtectedContainerHistory(tx, [companyId], []))).rejects.toThrow(
        "Invalid protected OTW scope"
      );
    });
  });

  it("names its receiving company, and a daybook page keeps its text when that cannot be read", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const found = () => resolvePurchaseOrderDestination(trade.sourcePoId, w.sourceCompanyId, trade.containerId);
      expect(await found()).toEqual({ companyId: w.destinationCompanyId, companyName: `${w.tag} E Holdings` });
      const outage = vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("read failed"));
      expect(await found()).toBeNull();
      outage.mockRestore();
      const item = (id: number) => ({
        _type: "voucher",
        data: {
          id,
          companyId: w.destinationCompanyId,
          voucherType: "Purchase",
          description: `Old linked container purchase - ${w.tag}A`,
        },
      });
      const [linked, other] = (await withLinkedPurchaseNarrations(
        [item(trade.vouchers.destinationPurchase), item(trade.vouchers.sale)],
        w.destinationCompanyId
      )) as ReturnType<typeof item>[];
      expect(linked.data.description).toContain(`EXT-${w.tag}`);
      expect(other).toEqual(item(trade.vouchers.sale));
      const creditors = async (tx: DbTransaction) => {
        await assertTransactionCompanyScope(tx, w.sourceCompanyId);
        return freightCreditorChoices(tx, trade.tradeId, w.sourceCompanyId);
      };
      expect(await inTx(creditors)).toEqual([]);
      expect(await removeRetiredPaymentFromDaybook(w.sourceCompanyId, trade.vouchers.sale, w.userId)).toBe(false);
    });
  });
});

describe("a charge or payment shared between companies", () => {
  it("is entered by the parent's owner, for that parent's active containers", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const allocations = [{ tradeId: trade.tradeId, expectedVersion: 1, amount: "10.00" }];
      const charge = (tradeVersion: number, over: object = {}, role = "Owner") =>
        confirmSharedCharge(
          {
            ...{ sourceCompanyId: w.sourceCompanyId, invoiceKey: "INV-1", chargeType: "freight", faceAmount: "10.00" },
            ...{ evidenceReference: "Invoice 1", postingDate: "2026-06-10", requestKey: `${w.tag}-charge` },
            ...{ reason: "Shared freight", allocations: [{ ...allocations[0], expectedVersion: tradeVersion }] },
            ...over,
          } as Parameters<typeof confirmSharedCharge>[0],
          w.identity(w.sourceCompanyId, role)
        );
      await expect(charge(1, {}, "Admin")).rejects.toThrow("Only the Properties Owner/Developer can confirm");
      const missing = [{ ...allocations[0], tradeId: 2147483000 }];
      await expect(charge(1, { allocations: missing })).rejects.toThrow("distinct active containers of one Properties");
      await expect(charge(2)).rejects.toThrow("The container price changed; refresh the invoice allocation");
      expect(
        await w.q("SELECT id FROM intercompany_shared_charge_invoices WHERE source_company_id=$1", [w.sourceCompanyId])
      ).toEqual([]);
      await expect(inTx((tx) => assertSharedFreightCreditorTx(tx, w.sourceCompanyId, "surcharge", 5))).rejects.toThrow(
        "Select an eligible freight creditor"
      );
      vi.stubEnv("NODE_ENV", "production");
      await expect(
        inTx((tx) => checkChosenPos(tx, {} as Parameters<typeof checkChosenPos>[1], [], "0", "2026-06-01"))
      ).rejects.toThrow("Historical payment requires verified committed lifecycle authority");
    });
  });

  it("a clearing account belongs to one pair of companies and starts empty", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const pair = () => inTx((tx) => clearingPair(tx, w.sourceCompanyId, w.destinationCompanyId));
      const made = await pair();
      expect(await pair()).toEqual(made);
      const both = [made.sourceId, made.targetId];
      expect(
        await refusal(w, ["UPDATE ledger_accounts SET opening_balance = 5 WHERE id = $1", [made.sourceId]], pair)
      ).toBe("Existing clearing account is not an approved zero-opening migration account");
      const link = "UPDATE intercompany_account_links SET active = FALSE WHERE source_ledger_account_id = $1";
      expect(await refusal(w, [link, [made.sourceId]], pair)).toBe(
        "Clearing account link is ambiguous or belongs to another pair"
      );
      const gone = "DELETE FROM intercompany_account_links WHERE source_ledger_account_id = $1";
      expect(await refusal(w, [gone, [made.sourceId]], pair)).toBe(
        "Existing clearing account lacks verified migration pairing"
      );
      expect(Object.values(await pair())).toEqual(both);
    });
  });
});

it("a trading workbook finds goods by their alias, and names each row it cannot match", async () => {
  await withRolledBackPool(async (client) => {
    const w = await createIntercompanyTradeWorld(client, { separateSourceStock: true });
    const [own] = await w.q<{ id: number }>("SELECT id FROM stock_items WHERE company_id=$1", [w.sourceCompanyId]);
    await rowInserter(w.one)("stock_item_code_aliases", {
      ...{ company_id: w.sourceCompanyId, stock_item_id: own.id, alias_code: "ALIAS1" },
    });
    const sheet = (barcode: string, quantity: string | number) =>
      workbookFile([
        ["Container_Number", "Supplier_Code", "PO_Number", "Item_Barcode", "Item_Name", "Quantity", "Rate", "Currency"],
        ["CONT1", "EXT", "PO1", barcode, "Bales", quantity, 3, "USD"],
      ]);
    const read = async (barcode: string, quantity: string | number) =>
      parseIntercompanyWorkbook(await sheet(barcode, quantity), "trade.xlsx", w.sourceCompanyId);
    const found = await read("ALIAS1", 2);
    expect(found.containers).toMatchObject([{ containerNumber: "CONT1", itemsTotal: 6 }]);
    await expect(read("ALIAS1", "many")).rejects.toMatchObject({ status: 400 });
  });
});
