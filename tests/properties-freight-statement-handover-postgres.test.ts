import { describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import {
  companies,
  containers,
  intercompanyImportBatches,
  intercompanyImportBatchContainers,
  intercompanyPaymentAllocations,
  intercompanyTradeLineLinks,
  intercompanyAuditEvents,
  poLineItems,
  purchaseOrders,
  vouchers,
} from "@shared/schema";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import {
  buildPhase2ParentReview,
  buildPhase2SupplierReview,
  buildPhase2CreditReview,
} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { collectCutoverDocuments } from "../server/services/intercompany/capture-cutover-baseline/collectCutoverDocuments";
import { collectCutoverCompanyControls } from "../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "../server/services/intercompany/capture-cutover-baseline/analyzeCutoverEvidence";
import { auditDigest, BASELINE_VERSION } from "../server/services/intercompany/payment-core/cutoverAuditCore";
import type { CutoverBaseline } from "../server/services/intercompany/payment-core/supplierTransferPlan";
import {
  prepareHistoricalOtwPlan,
  type HistoricalOtwRequest,
} from "../server/services/intercompany/payment-core/prepareHistoricalOtwPlan";
import { applyHistoricalOtwRehearsalTx } from "../server/services/intercompany/payment-core/applyHistoricalOtwRehearsalTx";
import { loadTradeTx } from "../server/services/intercompany/tradeSyncLoadTradeTx";
import { historicalOtwKey } from "../server/services/intercompany/payment-core/historicalOtwProvenance";
import { rehearseHistoricalLinkedTradeEditTx } from "../server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { previewStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverPreview";
import { executeStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverExecute";

/**
 * A converted (historical OTW) trade whose original parent freight creditor is
 * handed over by the audited statement handover: an authorized freight edit
 * then posts only the delta to the Properties successor, through the
 * version 2 freight handover check, and replays are idempotent.
 */
describe("Converted trade freight after a statement handover", () => {
  it("posts an authorized freight edit to the successor freight account", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const erp = w.destinationCompanyId,
        properties = w.sourceCompanyId,
        asOf = "2026-06-02";
      const external = await w.supplier(erp, "OTW-EXT", "Verified OTW creditor");
      const cash = await w.ledger(erp, "OTW-CASH", "Cash");
      const purchaseAccount = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id",
        [erp]
      );
      const freightAccount = await w.ledger(erp, "OTW-FREIGHT", "Liability");
      const goods = 80;
      const freight = 100 - goods;
      const containerId = await w.one(
        "INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',$4,$5,100) RETURNING id",
        [erp, w.tag + "HIST", external, goods, freight]
      );
      const purchase = await w.one(
        "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Purchase','2026-06-01',100) RETURNING id",
        [erp, w.tag + "HISTPO"]
      );
      await w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,100,0)",
        [purchase, purchaseAccount]
      );
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,$3)", [
        purchase,
        external,
        goods,
      ]);
      if (freightAccount !== null)
        await w.q(
          "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,20)",
          [purchase, freightAccount]
        );
      const payment = await w.one(
        "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Payment','2026-06-01',70) RETURNING id",
        [erp, w.tag + "HISTPAY"]
      );
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,70,0)", [
        payment,
        external,
      ]);
      await w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,70)",
        [payment, cash]
      );
      const poId = await w.one(
        "INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status,freight,freight_paid_by,freight_parent_account_id) VALUES($1,$2,$3,$4,$5,$6,'Open',$7,$8,$9) RETURNING id",
        [erp, containerId, external, purchase, w.tag + "HPO", goods, freight, "parent", freightAccount]
      );
      const lineId = await w.one(
        "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Bales',1,$3,$3) RETURNING id",
        [poId, w.stockItemId, goods]
      );
      if (freightAccount !== null)
        await w.q("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',20)", [
          containerId,
        ]);
      const ids = [erp, properties].sort((a, b) => a - b);
      await db.transaction(async (tx) => {
        const topology = await tx
          .select({
            id: companies.id,
            code: companies.code,
            name: companies.name,
            parentCompanyId: companies.parentCompanyId,
            companyType: companies.companyType,
            active: companies.active,
            baseCurrency: companies.baseCurrency,
          })
          .from(companies)
          .where(inArray(companies.id, ids))
          .orderBy(companies.id);
        const documents = await collectCutoverDocuments(tx, {
          erpCompanyId: erp,
          propertiesCompanyId: properties,
          allCompanyIds: ids,
          relatedCompanyIds: ids,
        });
        const controls = [];
        for (const companyId of ids) controls.push(await collectCutoverCompanyControls(tx, companyId, asOf));
        const analysis = analyzeCutoverEvidence({
          documents,
          controls,
          propertiesCompanyId: properties,
          erpCompanyId: erp,
          asOf,
        });
        const parentReview = buildPhase2ParentReview(documents, erp, asOf);
        const supplierReview = buildPhase2SupplierReview(
          documents,
          analysis.supplierRows,
          erp,
          properties,
          new Map(topology.map((c) => [c.id, c.companyType])),
          analysis.internalSupplierIds,
          new Map(topology.map((c) => [c.id, c.name]))
        );
        const creditReview = buildPhase2CreditReview(
          documents,
          erp,
          topology.filter((c) => c.parentCompanyId === erp).map((c) => c.id),
          parentReview
        );
        const phase2Review = {
          supplierReview,
          parentReview,
          creditReview,
          evidenceDigests: {
            supplierMasters: auditDigest(documents.supplierMasters),
            purchaseOrders: auditDigest(documents.pos),
            vouchers: auditDigest(documents.voucherRows),
            entries: auditDigest(documents.entries),
            companyControls: auditDigest(controls),
            stockMovements: auditDigest([]),
          },
          postingAuthorized: false as const,
        };
        const data: CutoverBaseline["data"] = {
          schemaVersion: BASELINE_VERSION,
          propertiesCompanyId: properties,
          erpCompanyId: erp,
          asOf,
          topology,
          affectedCompanyIds: ids,
          inventoryBasis: "current-inventory-at-snapshot",
          ledgerBasis: "historical-usd-debit-positive",
          documents,
          controls,
          stockMovements: [],
          analysis,
          phase2Review,
          parentChangeProposal: {
            oldGlobalParentValue: documents.globalParentValue,
            newGlobalParentId: properties,
            propertiesCurrentParentId: null,
            erpCurrentParentId: null,
            formerChildren: [],
            manualApprovalRequired: true,
          },
          postingAuthorized: false,
        };
        const baseline: CutoverBaseline = { digest: auditDigest(data), data };
        const request: HistoricalOtwRequest = {
          baselineDigest: baseline.digest,
          postingDate: asOf,
          reason: "Verified historical OTW pilot rehearsal",
          mappings: [
            {
              sourceSupplierId: external,
              action: "create",
              targetSupplierId: null,
              evidence: "Verified supplier identity",
            },
          ],
          containerIds: [containerId],
          confirmations: [{ containerId, cost: "100.00", evidence: "Original invoice and freight confirmed" }],
        };
        const plan = prepareHistoricalOtwPlan(baseline, request);
        expect(plan.data.rows[0].heldReasons).toEqual([]);
        expect(plan.data.rows[0].periodicEvidence).toMatchObject({
          purchaseAccountId: purchaseAccount,
          gross: "100.00",
          freightCredit: freight.toFixed(2),
        });
        expect(plan.data.rows[0].capitalization).toBeNull();
        expect(plan.data.readyContainerIds).toEqual([containerId]);
        expect(plan.data.landedTotal).toBe("100.00");
        const wrongCost = prepareHistoricalOtwPlan(baseline, {
          ...request,
          confirmations: [{ containerId, cost: "100.01", evidence: "Original invoice and freight confirmed" }],
        });
        expect(wrongCost.data.readyContainerIds).toEqual([]);
        const offloadedData = {
          ...data,
          documents: {
            ...documents,
            physical: documents.physical.map((c) => (c.id === containerId ? { ...c, status: "OFFLOADED" } : c)),
          },
        };
        const offloaded = { data: offloadedData, digest: auditDigest(offloadedData) };
        expect(
          prepareHistoricalOtwPlan(offloaded, { ...request, baselineDigest: offloaded.digest }).data.readyContainerIds
        ).toEqual([]);
        const result = await applyHistoricalOtwRehearsalTx(tx, baseline, request, plan.digest, {
          userId: w.userId,
          username: "historical-otw-test",
          role: "Developer",
        });
        const trade = result.results[0];
        expect(trade).toMatchObject({
          containerId,
          destinationPoId: poId,
          cost: "100.00",
          originalPurchaseVoucherId: purchase,
        });
        expect(result.supplierResults.signedTransferTotal).toBe("-10.00");
        const [physical] = await tx.select().from(containers).where(eq(containers.id, containerId));
        expect(physical.companyId).toBe(properties);
        expect(physical.status).toBe("OTW");
        const [dest] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId));
        expect(dest.supplierId).toBe(w.partnerSupplierId);
        const [line] = await tx.select().from(poLineItems).where(eq(poLineItems.id, lineId));
        expect(line.poId).toBe(poId);
        const [link] = await tx
          .select()
          .from(intercompanyTradeLineLinks)
          .where(eq(intercompanyTradeLineLinks.tradeId, trade.tradeId));
        expect(link.originalExcelRow).toBeNull();
        expect(link.originalPoLineId).toBe(lineId);
        const [imported] = await tx
          .select()
          .from(intercompanyImportBatchContainers)
          .where(eq(intercompanyImportBatchContainers.tradeId, trade.tradeId));
        const [batch] = await tx
          .select()
          .from(intercompanyImportBatches)
          .where(eq(intercompanyImportBatches.id, imported.batchId));
        expect(batch.originKind).toBe("historical-po");
        expect(batch.fileSha256).toBe(trade.manifestDigest);
        const [audit] = await tx
          .select()
          .from(intercompanyAuditEvents)
          .where(eq(intercompanyAuditEvents.eventKey, historicalOtwKey(containerId)));
        expect((audit.payload as { noNewExternalLiability: boolean }).noNewExternalLiability).toBe(true);
        expect(
          await tx
            .select()
            .from(intercompanyPaymentAllocations)
            .where(eq(intercompanyPaymentAllocations.tradeId, trade.tradeId))
        ).toHaveLength(0);
        const original = await tx
          .select()
          .from(vouchers)
          .where(and(inArray(vouchers.id, [purchase, payment]), eq(vouchers.companyId, erp)));
        expect(original).toHaveLength(2);
        expect(original.every((v) => !v.deletedAt)).toBe(true);
        expect((await loadTradeTx(tx, trade.tradeId, false)).originKind).toBe("historical-po");
        await expect(loadTradeTx(tx, trade.tradeId)).rejects.toThrow("dedicated lifecycle");
        const after = await collectCutoverCompanyControls(tx, erp, asOf);
        const get = (kind: string, id: number) =>
          after.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing;
        expect(get("ledger", purchaseAccount)).toBe("100.00");
        expect(get("ledger", w.accounts.destinationGitAccountId) ?? "0.00").toBe("0.00");
        if (freightAccount !== null) {
          expect(get("ledger", freightAccount)).toBe("-20.00");
          expect(dest.freightParentAccountId).toBeNull();
          expect(dest.freightPaidBy).toBe("supplier");
        }
        expect(get("ledger", cash)).toBe("-70.00");
        expect(get("supplier", external)).toBe("0.00");
        expect(get("supplier", w.partnerSupplierId)).toBe("-100.00");
        await expect(
          applyHistoricalOtwRehearsalTx(tx, baseline, request, plan.digest, {
            userId: w.userId,
            username: "historical-otw-test",
            role: "Developer",
          })
        ).rejects.toThrow();
        // Receipt is a separate lifecycle operation on the same canonical PO.
        // It must not recreate external liability or invent a periodic GIT journal.
        const verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
        // Statement handover of the original parent freight creditor, then an
        // authorized freight edit on the converted trade posts to the successor.
        // The fixture's single verified Intercompany link pair is the clearing pair.
        const input = { sourceCompanyId: erp, destinationCompanyId: properties, accountId: freightAccount };
        const reviewed = await previewStatementHandoverTx(tx, input);
        expect(reviewed.data.freight).toEqual({ tradeIds: [trade.tradeId], legacyPoCount: 0 });
        const receipt = await executeStatementHandoverTx(
          tx,
          { ...input, expectedDigest: reviewed.digest },
          { userId: w.userId, username: "historical-otw-test" }
        );
        expect(receipt.freightEventId).not.toBeNull();
        const charges = {
          freight: "21.00",
          surcharge: "0.00",
          fumigation: "0.00",
          documentCharges: "0.00",
          discount: "0.00",
          otherCharges: "0.00",
        };
        const edit = {
          tradeId: trade.tradeId,
          expectedVersion: verifiedTrade.version,
          requestKey: w.tag + "-handover-freight",
          postingDate: reviewed.data.handoverDate,
          reason: "Verified revised freight invoice",
          supplierAdjustmentReference: w.tag + "-freight-note",
          documentEvidence: "Verified carrier invoice",
          confirmedNewSupplierAdjustment: true as const,
          lines: [{ lineLinkId: link.id, quantity: "1", rate: goods.toFixed(2), itemName: "Bales" }],
          charges,
        };
        const edited = await rehearseHistoricalLinkedTradeEditTx(tx, edit, w.identity(erp, "Developer"), verifiedTrade);
        expect(edited).toMatchObject({ replayed: false });
        expect(
          await rehearseHistoricalLinkedTradeEditTx(tx, edit, w.identity(erp, "Developer"), verifiedTrade)
        ).toMatchObject({ revisionId: edited.revisionId, replayed: true });
        await assertTransactionCompanyScope(tx, properties);
        const parentAfter = await collectCutoverCompanyControls(
          tx,
          properties,
          await companyBusinessDate(properties, tx)
        );
        expect(
          parentAfter.ledger.find((l) => l.kind === "ledger" && l.id === receipt.successorAccountId)
            ?.historicalBaseClosing
        ).toBe("-21.00");
        await assertTransactionCompanyScope(tx, erp);
        const erpAfter = await collectCutoverCompanyControls(tx, erp, await companyBusinessDate(erp, tx));
        expect(
          erpAfter.ledger.find((l) => l.kind === "ledger" && l.id === freightAccount)?.historicalBaseClosing ?? "0.00"
        ).toBe("0.00");
        await assertOriginalVoucherEvidence(tx, baseline, ids);
        return;
      });
    });
  }, 120000);
});
