import { reversePeriodicLinkedReceiptTx } from "../server/services/intercompany/reversePeriodicLinkedReceiptTx";
import {
  buildPhase2ParentReview,
  buildPhase2SupplierReview,
  buildPhase2CreditReview,
} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import bcrypt from "bcryptjs";
import supertest from "supertest";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { readPropertiesCutoverOtw } from "../server/services/accounting/erp-net-position-otw/readPropertiesCutoverOtw";
import { companyStockValue } from "../server/services/inventory/stock-valuation/stockValuation";
import { holdLinkedReceiptTx } from "../server/services/intercompany/holdLinkedReceiptTx";
import { adjustInventory } from "../server/inventoryHelper";
import { loadLinkedPeriodicSuspensionPlanTx } from "../server/services/intercompany/loadLinkedPeriodicSuspensionPlanTx";
import { applyInitialLinkedReceiptCorrectionTx } from "../server/services/intercompany/applyInitialLinkedReceiptCorrectionTx";
import { bindLinkedReceiptCorrectionAdapters } from "../server/services/intercompany/linkedReceiptCorrectionAdapters";
import { restoreLinkedReceiptTx } from "../server/services/intercompany/restoreLinkedReceiptTx";
import { describe, expect, it, vi } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  companies,
  containers,
  intercompanyImportBatches,
  intercompanyImportBatchContainers,
  intercompanyPaymentAllocations,
  intercompanyTradeLineLinks,
  intercompanyAuditEvents,
  intercompanyDestinationReceipts,
  intercompanyDestinationReceiptItems,
  intercompanyTradeCancellations,
  inventory,
  poLineItems,
  purchaseOrders,
  vouchers,
} from "@shared/schema";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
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
import { rehearseHistoricalLinkedReceiptTx } from "../server/services/intercompany/receipt";
import { rehearseHistoricalCancellationTx } from "../server/services/intercompany/cancel";
import { rehearseHistoricalLinkedTradeEditTx } from "../server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit";
import { rehearseHistoricalMirroredPaymentTx } from "../server/services/intercompany/confirmMirroredPayment";
import { rehearseHistoricalPaymentReversalTx } from "../server/services/intercompany/paymentSync";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { defined } from "@shared/defined";

describe("Historical OTW conversion disposable database rehearsal", () => {
  it.each([
    ["direct-git", "receive"],
    ["periodic-supplier", "receive"],
    ["periodic-freight", "receive"],
    ["direct-git", "cancel"],
    ["periodic-supplier", "cancel"],
    ["periodic-freight", "cancel"],
    ["direct-git", "adjust-receive"],
    ["periodic-supplier", "adjust-receive"],
    ["periodic-freight", "adjust-receive"],
    ["direct-git", "charge-receive"],
    ["periodic-supplier", "charge-receive"],
    ["periodic-freight", "charge-receive"],
    ["periodic-supplier", "payment-reverse"],
    ["periodic-supplier", "identity-receive"],
    ["direct-git", "local-receive"],
    ["periodic-supplier", "local-receive"],
    ["periodic-freight", "local-receive"],
    ["periodic-supplier", "shortage-plan"],
    ["periodic-supplier", "old-hold-stock"],
    ["periodic-supplier", "reverse-receive"],
  ] as const)(
    "preserves original canonical IDs, accounting basis and freight creditor (%s / %s)",
    async (mode, operation) => {
      await withRolledBackPool(async (client) => {
        const w = await createIntercompanyTradeWorld(client);
        const erp = w.destinationCompanyId,
          properties = w.sourceCompanyId,
          asOf = "2026-06-02";
        const external = await w.supplier(erp, "OTW-EXT", "Verified OTW creditor");
        const cash = await w.ledger(erp, "OTW-CASH", "Cash");
        const sourceCash = await w.ledger(properties, "OTW-RECEIVE", "Cash");
        const locationId = await w.one(
          "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Historic ERP receiving yard') RETURNING id",
          [erp, w.tag + "Y"]
        );
        const inventoryAccountId = await w.one(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
          [erp]
        );
        const purchaseAccount =
          mode === "direct-git"
            ? w.accounts.destinationGitAccountId
            : await w.one(
                "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id",
                [erp]
              );
        const freightAccount = mode === "periodic-freight" ? await w.ledger(erp, "OTW-FREIGHT", "Liability") : null;
        const goods = freightAccount === null ? 100 : 80;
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
          [
            erp,
            containerId,
            external,
            purchase,
            w.tag + "HPO",
            goods,
            freight,
            freightAccount === null ? "supplier" : "parent",
            freightAccount,
          ]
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
          if (mode === "direct-git") {
            expect(plan.data.rows[0].capitalization?.mode).toBe("direct-git");
            expect(plan.data.rows[0].periodicEvidence).toBeNull();
          } else {
            expect(plan.data.rows[0].periodicEvidence).toMatchObject({
              purchaseAccountId: purchaseAccount,
              gross: "100.00",
              freightCredit: freight.toFixed(2),
            });
            expect(plan.data.rows[0].capitalization).toBeNull();
          }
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
          expect(result.supplierResults.signedTransferTotal).toBe(freightAccount === null ? "-30.00" : "-10.00");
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
          if (mode !== "direct-git") expect(get("ledger", w.accounts.destinationGitAccountId) ?? "0.00").toBe("0.00");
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
          let verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
          let expectedCost = "100.00",
            expectedQty = 1,
            expectedStockItemId = w.stockItemId;
          if (operation === "payment-reverse") {
            const actor = w.identity(erp, "Developer");
            const paymentInput = {
              relationshipId: w.relationshipId,
              requestKey: w.tag + "-new-cash",
              paymentDate: "2026-06-10",
              currency: "USD" as const,
              transactionAmount: "40.00",
              historicalRate: "1",
              sourceReceiptAccount: { type: "cash" as const, id: sourceCash },
              destinationPaymentAccount: { type: "cash" as const, id: cash },
              transferReference: w.tag + "-actual",
              confirmationEvidence: "Both new cash movements verified for disposable test",
              reason: "New linked resale payment",
              confirmedSourceReceipt: true,
              confirmedDestinationPayment: true,
              allocations: [{ tradeId: trade.tradeId, expectedVersion: verifiedTrade.version, amount: "40.00" }],
            };
            const paid = await rehearseHistoricalMirroredPaymentTx(tx, paymentInput, actor);
            expect(paid).toMatchObject({ usdAmount: "40.00", unallocatedCredit: "0.00", replayed: false });
            expect(await rehearseHistoricalMirroredPaymentTx(tx, paymentInput, actor)).toMatchObject({
              paymentId: paid.paymentId,
              replayed: true,
            });
            const reverseInput = {
              paymentId: paid.paymentId,
              requestKey: w.tag + "-cash-reverse",
              reversalDate: "2026-06-11",
              reason: "Both new cash movements reversed",
              confirmedSourceReversal: true,
              confirmedDestinationReversal: true,
            };
            await expect(
              rehearseHistoricalPaymentReversalTx(tx, { ...reverseInput, reversalDate: "2026-06-09" }, actor)
            ).rejects.toThrow();
            const reversed = await rehearseHistoricalPaymentReversalTx(tx, reverseInput, actor);
            expect(reversed).toMatchObject({ paymentId: paid.paymentId, reversed: true, replayed: false });
            expect(await rehearseHistoricalPaymentReversalTx(tx, reverseInput, actor)).toMatchObject({
              paymentId: paid.paymentId,
              replayed: true,
            });
            await expect(
              rehearseHistoricalPaymentReversalTx(tx, { ...reverseInput, reason: "Changed proof" }, actor)
            ).rejects.toThrow();
            const events = await tx
              .select()
              .from(intercompanyPaymentAllocations)
              .where(eq(intercompanyPaymentAllocations.paymentId, paid.paymentId));
            expect(events.map((e) => e.allocationKind).sort()).toEqual(["manual", "reversal_release"]);
            expect(events.reduce((sum, e) => sum + Number(e.amount), 0)).toBe(0);
            await assertTransactionCompanyScope(tx, erp);
            const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
            expect(final.ledger.find((l) => l.kind === "ledger" && l.id === cash)?.historicalBaseClosing).toBe(
              "-70.00"
            );
            expect(
              final.ledger.find((l) => l.kind === "supplier" && l.id === w.partnerSupplierId)?.historicalBaseClosing
            ).toBe("-100.00");
            await assertTransactionCompanyScope(tx, properties);
            const parent = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
            expect(
              parent.ledger.find((l) => l.kind === "ledger" && l.id === sourceCash)?.historicalBaseClosing ?? "0.00"
            ).toBe("0.00");
            expect(
              parent.ledger.find(
                (l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId
              )?.historicalBaseClosing
            ).toBe("-30.00");
            await assertOriginalVoucherEvidence(tx, baseline, ids);
            return;
          }
          if (operation === "adjust-receive") {
            const actor = w.identity(erp, "Developer");
            const first = {
              tradeId: trade.tradeId,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-goods-increase",
              postingDate: "2026-06-10",
              reason: "New supplier quantity and price correction",
              supplierAdjustmentReference: w.tag + "-debit-note",
              documentEvidence: "New supplier invoice correction confirmed in rehearsal",
              confirmedNewSupplierAdjustment: true as const,
              lines: [{ lineLinkId: link.id, quantity: "2", rate: ((goods + 20) / 2).toFixed(2), itemName: "Bales" }],
            };
            const increased = await rehearseHistoricalLinkedTradeEditTx(tx, first, actor, verifiedTrade);
            expect(increased).toMatchObject({ landedCost: "120.00", replayed: false });
            expect(await rehearseHistoricalLinkedTradeEditTx(tx, first, actor, verifiedTrade)).toMatchObject({
              revisionId: increased.revisionId,
              replayed: true,
            });
            await expect(
              rehearseHistoricalLinkedTradeEditTx(
                tx,
                { ...first, documentEvidence: "Different original evidence" },
                actor,
                verifiedTrade
              )
            ).rejects.toThrow();
            verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
            const second = {
              ...first,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-goods-decrease",
              postingDate: "2026-06-11",
              supplierAdjustmentReference: w.tag + "-credit-note",
              documentEvidence: "New supplier credit note separately confirmed",
              lines: [{ ...first.lines[0], rate: ((goods + 10) / 2).toFixed(2) }],
            };
            expect(await rehearseHistoricalLinkedTradeEditTx(tx, second, actor, verifiedTrade)).toMatchObject({
              landedCost: "110.00",
              replayed: false,
            });
            verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
            expectedCost = "110.00";
            expectedQty = 2;
            await assertTransactionCompanyScope(tx, erp);
            const revised = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
            expect(
              revised.ledger.find((l) => l.kind === "ledger" && l.id === purchaseAccount)?.historicalBaseClosing
            ).toBe(expectedCost);
            if (freightAccount !== null)
              expect(
                revised.ledger.find((l) => l.kind === "ledger" && l.id === freightAccount)?.historicalBaseClosing
              ).toBe("-20.00");
            await assertTransactionCompanyScope(tx, properties);
            const parent = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
            expect(
              parent.ledger.find(
                (l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId
              )?.historicalBaseClosing
            ).toBe(freightAccount === null ? "-40.00" : "-20.00");
            await assertOriginalVoucherEvidence(tx, baseline, ids);
          }
          if (operation === "charge-receive") {
            const charges = {
              freight: freight.toFixed(2),
              surcharge: "10.00",
              fumigation: "2.00",
              documentCharges: "5.00",
              discount: "3.00",
              otherCharges: "6.00",
            };
            const first = {
              tradeId: trade.tradeId,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-charges-increase",
              postingDate: "2026-06-10",
              reason: "Verified revised charges",
              supplierAdjustmentReference: w.tag + "-charges-debit",
              documentEvidence: "Verified new invoice charges",
              confirmedNewSupplierAdjustment: true as const,
              lines: [{ lineLinkId: link.id, quantity: "1", rate: goods.toFixed(2), itemName: "Bales" }],
              charges,
            };
            if (freightAccount !== null)
              await expect(
                tx.transaction((nested) =>
                  rehearseHistoricalLinkedTradeEditTx(
                    nested,
                    { ...first, charges: { ...charges, freight: "21.00" } },
                    w.identity(erp, "Developer"),
                    verifiedTrade
                  )
                )
              ).rejects.toThrow(/migrate original parent freight/i);
            const edited = await rehearseHistoricalLinkedTradeEditTx(
              tx,
              first,
              w.identity(erp, "Developer"),
              verifiedTrade
            );
            expect(edited).toMatchObject({ landedCost: "120.00", replayed: false });
            expect(
              await rehearseHistoricalLinkedTradeEditTx(tx, first, w.identity(erp, "Developer"), verifiedTrade)
            ).toMatchObject({ revisionId: edited.revisionId, replayed: true });
            verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
            const second = {
              ...first,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-charges-decrease",
              postingDate: "2026-06-11",
              supplierAdjustmentReference: w.tag + "-charges-credit",
              charges: { ...charges, surcharge: "0.00" },
            };
            expect(
              await rehearseHistoricalLinkedTradeEditTx(tx, second, w.identity(properties, "Developer"), verifiedTrade)
            ).toMatchObject({ landedCost: "110.00", replayed: false });
            const latest = await loadTradeTx(tx, trade.tradeId, false);
            verifiedTrade = latest.trade;
            expectedCost = "110.00";
            expectedQty = 1;
            for (const po of [latest.source[0].po, latest.destination.po]) {
              expect(po.freight).toBe(freight.toFixed(2));
              expect(po.surcharge).toBe("0.00");
              expect(po.fumigation).toBe("2.00");
              expect(po.documentCharges).toBe("5.00");
              expect(po.discount).toBe("3.00");
              expect(po.otherCharges).toBe("6.00");
            }
            await assertOriginalVoucherEvidence(tx, baseline, ids);
          }
          if (operation === "identity-receive") {
            const charges = {
              freight: "20.00",
              surcharge: "0.00",
              fumigation: "0.00",
              documentCharges: "0.00",
              discount: "0.00",
              otherCharges: "0.00",
            };
            const base = {
              tradeId: trade.tradeId,
              postingDate: "2026-06-10",
              reason: "Reviewed historical correction",
              documentEvidence: "Verified supplier correction and full unpaid freight document",
              confirmedNewSupplierAdjustment: true as const,
              lines: [{ lineLinkId: link.id, quantity: "1", rate: goods.toFixed(2), itemName: "Bales" }],
              charges,
            };
            const edit = async (
              suffix: string,
              companyId: number,
              patch: Partial<Parameters<typeof rehearseHistoricalLinkedTradeEditTx>[1]>
            ) => {
              const input = {
                ...base,
                ...patch,
                expectedVersion: verifiedTrade.version,
                requestKey: w.tag + "-identity-" + suffix,
                supplierAdjustmentReference: w.tag + "-doc-" + suffix,
              };
              const result = await rehearseHistoricalLinkedTradeEditTx(
                tx,
                input,
                w.identity(companyId, "Developer"),
                verifiedTrade
              );
              expect(
                await rehearseHistoricalLinkedTradeEditTx(tx, input, w.identity(companyId, "Developer"), verifiedTrade)
              ).toMatchObject({ revisionId: result.revisionId, replayed: true });
              verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
              return result;
            };
            const creditor = await w.ledger(properties, "OTW-NEW-FREIGHT", "Liability");
            const creditor2 = await w.ledger(properties, "OTW-NEW-FREIGHT-2", "Liability");
            expect(await edit("initial-freight", erp, {})).toMatchObject({ landedCost: "120.00" });
            const invalid = {
              ...base,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-invalid-creditor",
              supplierAdjustmentReference: w.tag + "-invalid-doc",
              freightPayerChange: {
                creditor: { payer: "parent" as const, accountId: sourceCash },
                confirmedUnpaidFreight: true as const,
              },
            };
            await expect(
              tx.transaction((nested) =>
                rehearseHistoricalLinkedTradeEditTx(nested, invalid, w.identity(properties, "Developer"), verifiedTrade)
              )
            ).rejects.toThrow(/eligible Properties freight liability/i);
            expect(
              await edit("supplier-to-agent", erp, {
                freightPayerChange: {
                  creditor: { payer: "parent", accountId: creditor },
                  confirmedUnpaidFreight: true,
                },
              })
            ).toMatchObject({ landedCost: "120.00" });
            const balance = async (kind: string, id: number) => {
              await assertTransactionCompanyScope(tx, properties);
              const controls = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
              return controls.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
            };
            const targetSupplierId = result.supplierResults.results[0].targetSupplierId;
            expect(await balance("ledger", creditor)).toBe("-20.00");
            expect(await balance("supplier", targetSupplierId)).toBe("-30.00");
            expect(
              await edit("agent-to-agent", properties, {
                freightPayerChange: {
                  creditor: { payer: "parent", accountId: creditor2 },
                  confirmedUnpaidFreight: true,
                },
              })
            ).toMatchObject({ landedCost: "120.00" });
            expect(await balance("ledger", creditor)).toBe("0.00");
            expect(await balance("ledger", creditor2)).toBe("-20.00");
            const moreFreight = { ...charges, freight: "25.00" };
            expect(await edit("increase", erp, { charges: moreFreight })).toMatchObject({ landedCost: "125.00" });
            expect(await balance("ledger", creditor2)).toBe("-25.00");
            expect(await balance("supplier", targetSupplierId)).toBe("-30.00");
            expect(
              await edit("return-supplier", properties, {
                charges: moreFreight,
                freightPayerChange: { creditor: { payer: "supplier", accountId: null }, confirmedUnpaidFreight: true },
              })
            ).toMatchObject({ landedCost: "125.00" });
            expect(await balance("ledger", creditor2)).toBe("0.00");
            expect(await balance("supplier", targetSupplierId)).toBe("-55.00");
            const current = await loadTradeTx(tx, trade.tradeId, false);
            const sourceStock = current.source[0].lines[0].stockItemId;
            await assertTransactionCompanyScope(tx, erp);
            const nextErpStock = await w.one(
              "INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,$2,'Corrected Bales',uom FROM stock_items WHERE id=$3 RETURNING id",
              [erp, w.tag + "-CORRECTED", w.stockItemId]
            );
            await assertTransactionCompanyScope(tx, properties);
            const nextSourceStock = await w.one(
              "INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,$2,'Corrected Bales',uom FROM stock_items WHERE id=$3 RETURNING id",
              [properties, w.tag + "-CORRECTED", sourceStock]
            );
            await expect(
              tx.transaction((nested) =>
                nested
                  .update(poLineItems)
                  .set({ stockItemId: nextSourceStock, itemName: "Corrected Bales" })
                  .where(eq(poLineItems.id, link.sourceLineId))
              )
            ).rejects.toMatchObject({
              cause: expect.objectContaining({ message: expect.stringContaining("synchronized editing workflow") }),
            });
            const originalLink = {
              ...base.lines[0],
              itemName: "Corrected Bales",
              replacementStockItemId: nextErpStock,
            };
            expect(await edit("article", erp, { charges: moreFreight, lines: [originalLink] })).toMatchObject({
              landedCost: "125.00",
            });
            const corrected = await loadTradeTx(tx, trade.tradeId, false);
            expect(corrected.source[0].lines[0]).toMatchObject({
              id: link.sourceLineId,
              stockItemId: nextSourceStock,
              itemName: "Corrected Bales",
            });
            expect(corrected.destination.lines[0]).toMatchObject({
              id: lineId,
              stockItemId: nextErpStock,
              itemName: "Corrected Bales",
            });
            expect(await balance("supplier", targetSupplierId)).toBe("-55.00");
            await w.q("SET CONSTRAINTS properties_historical_identity_revision_chain IMMEDIATE");
            await w.q("SET CONSTRAINTS properties_historical_identity_revision_chain DEFERRED");
            expectedCost = "125.00";
            expectedStockItemId = nextErpStock;
            await assertOriginalVoucherEvidence(tx, baseline, ids);
          }
          if (operation === "cancel") {
            const cancellationInput = {
              tradeId: trade.tradeId,
              expectedVersion: verifiedTrade.version,
              requestKey: w.tag + "-cancel",
              postingDate: "2026-06-20",
              reason: "Cancel only the new internal resale",
              cancellationEvidence:
                "Verified goods not received; preserve historical supplier invoice and migration balances",
              sharedChargeDecision: "none" as const,
              confirmGoodsNotReceived: true,
              confirmNoRealCashReversal: true,
            };
            const actor = w.identity(erp, "Developer");
            const canceled = await rehearseHistoricalCancellationTx(tx, cancellationInput, actor, verifiedTrade);
            expect(canceled).toMatchObject({
              tradeId: trade.tradeId,
              canceled: true,
              replayed: false,
              releasedCredit: "0.00",
            });
            await assertTransactionCompanyScope(tx, erp);
            const [record] = await tx
              .select()
              .from(intercompanyTradeCancellations)
              .where(eq(intercompanyTradeCancellations.tradeId, trade.tradeId));
            expect(record.landedCost).toBe("100.00");
            const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
            const balance = (kind: string, id: number) =>
              final.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
            expect(balance("ledger", purchaseAccount)).toBe("0.00");
            expect(balance("supplier", w.partnerSupplierId)).toBe("0.00");
            expect(balance("ledger", cash)).toBe("-70.00");
            if (freightAccount !== null) expect(balance("ledger", freightAccount)).toBe("-20.00");
            const source = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
            expect(
              source.ledger.find(
                (l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId
              )?.historicalBaseClosing
            ).toBe(freightAccount === null ? "-30.00" : "-10.00");
            expect(
              source.ledger.find((l) => l.kind === "ledger" && l.id === w.accounts.sourceReceivableAccountId)
                ?.historicalBaseClosing ?? "0.00"
            ).toBe("0.00");
            expect(await rehearseHistoricalCancellationTx(tx, cancellationInput, actor, verifiedTrade)).toMatchObject({
              cancellationId: record.id,
              replayed: true,
            });
            await expect(
              rehearseHistoricalCancellationTx(
                tx,
                { ...cancellationInput, reason: "Changed cancel evidence" },
                actor,
                verifiedTrade
              )
            ).rejects.toThrow();
            await assertOriginalVoucherEvidence(tx, baseline, ids);
            return;
          }
          const shortageTest = operation === "shortage-plan" || operation === "old-hold-stock";
          const withLocalCharges = operation === "local-receive" || operation === "reverse-receive" || shortageTest;
          const localCharge = withLocalCharges ? "20.00" : "0.00";
          const finalInventory = (Number(expectedCost) + Number(localCharge)).toFixed(2);
          // Subsidiary duties/transporter agents use Loans ledgers in production.
          const localAccount = withLocalCharges
            ? await w.ledger(erp, "OTW-LOCAL-AGENT", mode === "periodic-supplier" ? "Loans" : "Liability")
            : null;
          const receiptInput = {
            tradeId: trade.tradeId,
            expectedVersion: verifiedTrade.version,
            requestKey: w.tag + "-receipt",
            postingDate: "2026-06-20",
            locationId,
            inventoryAccountId,
            arrivalEvidence: "Verified physical arrival for historical receipt test",
            reason: "Verified stock receipt",
            confirmPhysicalArrival: true,
            confirmNoAdditionalUnpostedCharges: true,
            ...(localAccount === null
              ? {}
              : {
                  localCharges: [
                    { kind: "duties" as const, description: "Duties", amount: "8.50", creditAccountId: localAccount },
                    {
                      kind: "transport" as const,
                      description: "Transport",
                      amount: "11.50",
                      creditAccountId: localAccount,
                    },
                  ],
                }),
          };
          const receiver = w.identity(erp, "Developer");
          if (shortageTest) {
            await assertTransactionCompanyScope(tx, erp);
            await adjustInventory(tx, locationId, expectedStockItemId, -1, erp, 25, "disposable-shortage-plan");
            const [pre] = await tx
              .select()
              .from(inventory)
              .where(
                and(
                  eq(inventory.companyId, erp),
                  eq(inventory.locationId, locationId),
                  eq(inventory.stockItemId, expectedStockItemId)
                )
              );
            expect(pre).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
            const posted = await rehearseHistoricalLinkedReceiptTx(
              tx,
              { ...receiptInput, allowStockVariance: true },
              receiver,
              verifiedTrade
            );
            await assertTransactionCompanyScope(tx, erp);
            const { plan } = await loadLinkedPeriodicSuspensionPlanTx(tx, {
              companyId: erp,
              receiptId: posted.receiptId,
            });
            expect(plan).toMatchObject([
              {
                stockItemId: expectedStockItemId,
                quantity: "1.000",
                grossValue: "120.00",
                inventoryValue: "25.00",
                settlementVariance: "95.00",
                shortageAdded: "1.000",
                after: { quantity: "-1.000", totalValue: "-25.00", costMemory: "25.0000000" },
              },
            ]);
            const charges = async () =>
              (
                await tx.execute<{ optional: boolean }>(sql`
            SELECT v.optional FROM public.vouchers v JOIN public.intercompany_receipt_local_charge_vouchers c
              ON c.voucher_id=v.id AND c.destination_company_id=v.company_id
            WHERE c.trade_id=${trade.tradeId} AND c.destination_company_id=${erp} ORDER BY c.position
          `)
              ).rows;
            expect(await charges()).toEqual([{ optional: false }, { optional: false }]);
            await w.q("SET CONSTRAINTS ALL IMMEDIATE");
            await w.q("SET CONSTRAINTS ALL DEFERRED");
            await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [properties, erp]);
            await w.q(
              "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
              [String(properties)]
            );
            await w.q(
              "INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id",
              [erp, w.accounts.destinationPayableAccountId]
            );
            await tx.execute(sql`
            INSERT INTO public.properties_purchasing_enrollments
              (erp_company_id,properties_company_id,relationship_id,new_child_credit_account_id,
              new_parent_receivable_account_id,cutover_digest,effective_date)
            SELECT ${erp},${properties},id,destination_payable_account_id,source_receivable_account_id,
              ${baseline.digest},'2026-06-02'::date FROM public.intercompany_relationship_policies
            WHERE id=${w.relationshipId}
          `);
            expect((await readPropertiesCutoverOtw(erp, "2026-06-20", tx)).additionalUsd).toBe("0.00");
            const priorVersion = operation === "old-hold-stock" ? 2 : 1;
            if (operation === "old-hold-stock") {
              // Simulate the event left by the older status-only action, without
              // fabricating stock movement evidence or changing the real receipt.
              await tx.insert(intercompanyAuditEvents).values({
                eventKey: `ic-linked-receipt-lifecycle:${posted.receiptId}:2`,
                relationshipId: w.relationshipId,
                sourceCompanyId: properties,
                actorUserId: w.userId,
                eventType: "intercompany-linked-receipt-lifecycle",
                sourceReference: String(containerId),
                payload: {
                  mode: "hold",
                  state: "suspended",
                  version: 2,
                  action: "suspend",
                  destinationCompanyId: erp,
                  receiptId: posted.receiptId,
                  tradeId: trade.tradeId,
                  stock: [],
                  journals: [],
                  originalPostingDate: "2026-06-20",
                  heldPostingDate: "2026-06-20",
                  postingDate: null,
                  optionalVoucherIds: [],
                },
              });
              const [{ dbName }] = await w.q<{ dbName: string }>('SELECT current_database() AS "dbName"');
              vi.stubEnv("PROPERTIES_TEST_CUTOVER_ENABLE", "COMMIT_ISOLATED_TEST_ONLY");
              vi.stubEnv("PROPERTIES_TEST_CUTOVER_DATABASE", dbName);
              vi.stubEnv("PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE", "unconnected_production_placeholder");
              vi.stubEnv("PROPERTIES_PRODUCTION_OTW_ENABLE", undefined);
              try {
                await tx
                  .insert(intercompanyAuditEvents)
                  .values({
                    eventKey: w.tag + "-test-commit",
                    relationshipId: w.relationshipId,
                    sourceCompanyId: properties,
                    actorUserId: w.userId,
                    sourceReference: w.tag,
                    eventType: "properties-isolated-test-cutover-committed",
                    payload: {
                      committed: true,
                      database: dbName,
                      productionActivationAuthorized: false,
                      otwSummary: {
                        containers: [
                          {
                            tradeId: trade.tradeId,
                            containerId,
                            destinationPoId: poId,
                            sourcePoId: verifiedTrade.originalSupplierPoId,
                            manifestDigest: trade.manifestDigest,
                          },
                        ],
                      },
                    },
                  });
                const password = "sandbox-linked-receipt-password";
                await w.q("UPDATE users SET password=$1 WHERE id=$2", [await bcrypt.hash(password, 4), w.userId]);
                const [{ username }] = await w.q<{ username: string }>("SELECT username FROM users WHERE id=$1", [
                  w.userId,
                ]);
                const agent = supertest.agent(await rolledBackApp());
                const login = await agent
                  .post("/api/auth/login")
                  .set("X-Forwarded-For", "10.77.29.55")
                  .send({ username, password });
                expect(login.status, login.text).toBe(200);
                const selected = await agent.post("/api/auth/set-company").send({ companyId: erp });
                expect(selected.status, selected.text).toBe(200);
                const route = `/api/offloads/-${posted.receiptId}/toggle-optional`;
                const operation = {
                  clientRequestId: w.tag + "-suspend-http",
                  linkedReceipt: {
                    action: "suspend",
                    expectedVersion: 2,
                    expectedPostingDate: "2026-06-20",
                    reason: "Complete previous stock hold",
                  },
                };
                const held = await agent.post(route).send(operation);
                expect(held.status, held.text).toBe(200);
                expect(held.body).toMatchObject({
                  state: "suspended",
                  version: 3,
                  stockApplied: true,
                  replayed: false,
                });
                const again = await agent.post(route).send(operation);
                expect(again.status, again.text).toBe(200);
                expect(again.body).toMatchObject({ replayed: true });
                await assertTransactionCompanyScope(tx, erp);
                const [afterHold] = await tx.select().from(inventory).where(eq(inventory.id, pre.id));
                expect(afterHold).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
                expect(await charges()).toEqual([{ optional: true }, { optional: true }]);
                const back = await agent
                  .post(route)
                  .send({
                    clientRequestId: w.tag + "-restore-http",
                    linkedReceipt: { ...operation.linkedReceipt, action: "restore", expectedVersion: 3 },
                  });
                expect(back.status, back.text).toBe(200);
                expect(back.body).toMatchObject({ state: "active", version: 4, stockApplied: true });
                await assertTransactionCompanyScope(tx, erp);
                const snapshot = async () => ({
                  inventory: (await tx.select().from(inventory).where(eq(inventory.id, pre.id)))[0],
                  moves: await w.q(
                    "SELECT * FROM canonical_stock_movements WHERE company_id=$1 AND stock_item_id=$2 ORDER BY id",
                    [erp, expectedStockItemId]
                  ),
                  ledger: await w.q(
                    "SELECT ve.* FROM voucher_entries ve JOIN intercompany_receipt_local_charge_vouchers c ON c.voucher_id=ve.voucher_id WHERE c.trade_id=$1 ORDER BY ve.id",
                    [trade.tradeId]
                  ),
                });
                const before = await snapshot();
                const change = {
                  clientRequestId: w.tag + "-redate-http",
                  linkedReceipt: {
                    action: "correct-date",
                    expectedVersion: 4,
                    expectedPostingDate: "2026-06-20",
                    postingDate: "2026-06-21",
                    reason: "Correct the offload and linked charge dates",
                  },
                };
                const dated = await agent.post(route).send(change);
                expect(dated.status, dated.text).toBe(200);
                expect(dated.body).toMatchObject({
                  state: "active",
                  version: 5,
                  postingDate: "2026-06-21",
                  replayed: false,
                });
                expect((await agent.post(route).send(change)).body).toMatchObject({ version: 5, replayed: true });
                await assertTransactionCompanyScope(tx, erp);
                const updated = await w.q<{ date: string; effective: string; optional: boolean }>(
                  "SELECT v.voucher_date::date::text AS date,v.effective_date::date::text AS effective,v.optional FROM vouchers v JOIN intercompany_receipt_local_charge_vouchers c ON c.voucher_id=v.id WHERE c.trade_id=$1 ORDER BY c.position",
                  [trade.tradeId]
                );
                expect(updated).toEqual(
                  Array(2).fill({ date: "2026-06-21", effective: "2026-06-21", optional: false })
                );
                expect(await snapshot()).toEqual(before);
                const readback = await agent.get(`/api/offloads/-${posted.receiptId}`);
                expect(readback.status, readback.text).toBe(200);
                expect(readback.body).toMatchObject({ offloadedAt: "2026-06-21", linkedReceiptLifecycleVersion: 5 });
                const voucherIds = dated.body.voucherIds as number[];
                expect(voucherIds).toHaveLength(2);
                const dayRows = async (day: string) => {
                  const response = await agent
                    .get("/api/daybook")
                    .query({ startDate: day, endDate: day, page: 1, limit: 100 });
                  expect(response.status, response.text).toBe(200);
                  return response.body.items.filter(
                    (row: { _type: string; data: { id: number } }) =>
                      (row._type === "offload" && row.data.id === -posted.receiptId) ||
                      (row._type === "voucher" && voucherIds.includes(row.data.id))
                  );
                };
                expect(await dayRows("2026-06-20")).toHaveLength(0);
                expect(await dayRows("2026-06-21")).toHaveLength(3);
                const stale = await agent
                  .post(route)
                  .send({
                    ...change,
                    clientRequestId: w.tag + "-stale-date",
                    linkedReceipt: { ...change.linkedReceipt, postingDate: "2026-06-22" },
                  });
                expect(stale.status, stale.text).toBe(409);
                await assertTransactionCompanyScope(tx, erp);
                expect(
                  (
                    await w.q("SELECT posting_date::text AS day FROM intercompany_destination_receipts WHERE id=$1", [
                      posted.receiptId,
                    ])
                  )[0]
                ).toEqual({ day: "2026-06-20" });
                expect(await snapshot()).toEqual(before);
                await expect(
                  tx.transaction(async (savepoint) => {
                    await savepoint.execute(sql`UPDATE public.vouchers SET voucher_date='2026-06-22'
                  WHERE id=${voucherIds[0]} AND company_id=${erp}`);
                  })
                ).rejects.toThrow();
                const suspendAgain = await agent
                  .post(route)
                  .send({
                    clientRequestId: w.tag + "-suspend-stays-redated",
                    linkedReceipt: {
                      action: "suspend",
                      expectedVersion: 5,
                      expectedPostingDate: "2026-06-21",
                      reason: "Verify suspension after date correction",
                    },
                  });
                expect(suspendAgain.status, suspendAgain.text).toBe(200);
                expect(suspendAgain.body).toMatchObject({ heldPostingDate: "2026-06-21", version: 6 });
                expect((await agent.get(`/api/offloads/-${posted.receiptId}`)).body).toMatchObject({
                  offloadedAt: "2026-06-21",
                  optional: true,
                });
                const restoreAgain = await agent
                  .post(route)
                  .send({
                    clientRequestId: w.tag + "-restore-stays-redated",
                    linkedReceipt: {
                      action: "restore",
                      expectedVersion: 6,
                      expectedPostingDate: "2026-06-21",
                      reason: "Verify restore retains corrected date",
                    },
                  });
                expect(restoreAgain.status, restoreAgain.text).toBe(200);
                expect(restoreAgain.body).toMatchObject({ postingDate: "2026-06-21", version: 7 });
                return;
              } finally {
                vi.unstubAllEnvs();
              }
            }
            const suspended = await holdLinkedReceiptTx(tx, {
              companyId: erp,
              receiptId: posted.receiptId,
              expectedVersion: priorVersion,
              action: "suspend",
              businessDate: "2026-06-21",
              actor: { userId: w.userId, reason: "Test exact suspension" },
            });
            expect(suspended).toMatchObject({ state: "suspended", version: priorVersion + 1, stockApplied: true });
            const takeStock = async () => (await tx.select().from(inventory).where(eq(inventory.id, pre.id)))[0];
            expect(await takeStock()).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
            expect(await charges()).toEqual([{ optional: true }, { optional: true }]);
            expect((await readPropertiesCutoverOtw(erp, "2026-06-20", tx)).additionalUsd).toBe("0.00");
            expect((await readPropertiesCutoverOtw(erp, "2026-06-21", tx)).additionalUsd).toBe("100.00");
            expect(await companyStockValue(tx, erp, "2026-06-21")).toBe("0.00");
            await expect(
              holdLinkedReceiptTx(tx, {
                companyId: erp,
                receiptId: posted.receiptId,
                expectedVersion: priorVersion + 1,
                action: "suspend",
                businessDate: "2026-06-21",
                actor: { userId: w.userId, reason: "Duplicate stock suspension" },
              })
            ).rejects.toThrow();
            const restored = await holdLinkedReceiptTx(tx, {
              companyId: erp,
              receiptId: posted.receiptId,
              expectedVersion: priorVersion + 1,
              action: "restore",
              businessDate: "2026-06-22",
              actor: { userId: w.userId, reason: "Verify exact restore" },
            });
            expect(restored).toMatchObject({ state: "active", version: priorVersion + 2, stockApplied: true });
            expect(await takeStock()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
            expect(await charges()).toEqual([{ optional: false }, { optional: false }]);
            expect((await readPropertiesCutoverOtw(erp, "2026-06-21", tx)).additionalUsd).toBe("100.00");
            expect((await readPropertiesCutoverOtw(erp, "2026-06-22", tx)).additionalUsd).toBe("0.00");
            await assertOriginalVoucherEvidence(tx, baseline, ids);
            return;
          }
          const posted = await rehearseHistoricalLinkedReceiptTx(
            tx,
            operation === "reverse-receive" ? { ...receiptInput, allowStockVariance: true } : receiptInput,
            receiver,
            verifiedTrade
          );
          expect(posted).toMatchObject({
            tradeId: trade.tradeId,
            landedCost: expectedCost,
            localChargeTotal: localCharge,
            inventoryValue: finalInventory,
            replayed: false,
          });
          await assertTransactionCompanyScope(tx, erp);
          const [receipt] = await tx
            .select()
            .from(intercompanyDestinationReceipts)
            .where(eq(intercompanyDestinationReceipts.id, posted.receiptId));
          expect(receipt.accountingBasis).toBe(mode === "direct-git" ? "git" : "historical-periodic");
          expect(receipt.localChargeTotal).toBe(localCharge);
          if (localAccount !== null) expect(receipt.localChargeVoucherId).not.toBeNull();
          else expect(receipt.localChargeVoucherId).toBeNull();
          if (localAccount !== null) {
            // One Payment per local charge, worded like the ordinary offload.
            const payments = async () =>
              (
                await tx.execute<{
                  id: number;
                  type: string;
                  number: string;
                  description: string;
                  total: string;
                  narrations: string[];
                }>(sql`
            SELECT v.id,v.voucher_type AS type,v.voucher_number AS number,v.description,v.total_amount::text AS total,
              (SELECT array_agg(DISTINCT e.narration) FROM voucher_entries e WHERE e.voucher_id=v.id) AS narrations
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=${receipt.tradeId} ORDER BY c.position`)
              ).rows;
            const containerNumber = (
              await tx.execute<{ n: string }>(sql`SELECT c.container_number AS n FROM intercompany_trades t
            JOIN containers c ON c.id=t.physical_container_id WHERE t.id=${receipt.tradeId}`)
            ).rows[0].n;
            const expected = [
              {
                type: "Payment",
                total: "8.50",
                description: "Duties paid for " + containerNumber,
                narrations: ["Duties paid for " + containerNumber],
              },
              {
                type: "Payment",
                total: "11.50",
                description: "Transport charges paid for " + containerNumber,
                narrations: ["Transport charges paid for " + containerNumber],
              },
            ];
            const posted = await payments();
            expect(posted).toMatchObject(expected);
            expect(posted[0].id).toBe(receipt.localChargeVoucherId);
            // Rebuild the former single-journal shape, then convert it like migration 0061 does.
            const ids = posted.map((row) => Number(row.id));
            await tx.execute(sql`SET LOCAL session_replication_role=replica`);
            await tx.execute(sql`UPDATE voucher_entries SET voucher_id=${ids[0]} WHERE voucher_id=${ids[1]}`);
            await tx.execute(sql`UPDATE voucher_entries e SET narration=CASE WHEN e.id IN (SELECT id FROM voucher_entries WHERE voucher_id=${ids[0]} ORDER BY id LIMIT 2)
            THEN ${"Duties for " + containerNumber} ELSE ${"Transport for " + containerNumber} END WHERE e.voucher_id=${ids[0]}`);
            await tx.execute(sql`UPDATE vouchers SET voucher_type='Journal',total_amount=20,voucher_number=${"JV-legacy-" + ids[0]},
            description=${"Local offload charges for " + containerNumber} WHERE id=${ids[0]}`);
            await tx.execute(sql`DELETE FROM accounting_posting_requests WHERE voucher_id IN (${ids[0]},${ids[1]})
            AND source_type='ic-linked-local-offload-charge'`);
            await tx.execute(
              sql`DELETE FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=${receipt.tradeId}`
            );
            await tx.execute(sql`DELETE FROM vouchers WHERE id=${ids[1]}`);
            await tx.execute(sql`SET LOCAL session_replication_role=origin`);
            // Run the conversion as a deploy migration does: a role bound by the tenant row
            // policies, with no company context of its own.
            const scope = (
              await tx.execute<{
                company: string;
                ids: string;
              }>(sql`SELECT current_setting('app.current_company_id',true) AS company,
            current_setting('app.authorized_company_ids',true) AS ids`)
            ).rows[0];
            await tx.execute(sql`CREATE ROLE ic_split_migrator NOSUPERUSER NOBYPASSRLS`);
            await tx.execute(sql`GRANT USAGE ON SCHEMA public TO ic_split_migrator`);
            await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO ic_split_migrator`);
            await tx.execute(sql`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ic_split_migrator`);
            await tx.execute(
              sql`SELECT set_config('app.current_company_id','',true), set_config('app.authorized_company_ids','',true)`
            );
            await tx.execute(sql`SET LOCAL ROLE ic_split_migrator`);
            // As migration 0061 does before it converts.
            await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','on',true)`);
            const converted = await tx.execute<{ n: number }>(
              sql`SELECT public.ic_split_linked_local_charge_journals() AS n`
            );
            // The migration commits in this same context, so its deferred guards run here too.
            await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
            await tx.execute(sql`RESET ROLE`);
            await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','',true)`);
            await tx.execute(
              sql`SELECT set_config('app.current_company_id',${scope.company ?? ""},true), set_config('app.authorized_company_ids',${scope.ids ?? ""},true)`
            );
            expect(Number(converted.rows[0].n)).toBe(1);
            const after = await payments();
            expect(after).toMatchObject(expected);
            expect(after[0].id).toBe(ids[0]);
            expect(after.every((row) => /^PV-/.test(row.number))).toBe(true);
            expect(
              Number(
                (await tx.execute<{ n: number }>(sql`SELECT public.ic_split_linked_local_charge_journals() AS n`))
                  .rows[0].n
              )
            ).toBe(0);
          }
          if (mode === "direct-git") expect(receipt.receiptVoucherId).not.toBeNull();
          else expect(receipt.receiptVoucherId).toBeNull();
          const items = await tx
            .select()
            .from(intercompanyDestinationReceiptItems)
            .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id));
          expect(items).toHaveLength(1);
          expect(items[0]).toMatchObject({
            stockItemId: expectedStockItemId,
            quantity: expectedQty.toFixed(3),
            landedValue: finalInventory,
            valueMoved: finalInventory,
          });
          const [receivedStock] = await tx
            .select()
            .from(inventory)
            .where(
              and(
                eq(inventory.companyId, erp),
                eq(inventory.locationId, locationId),
                eq(inventory.stockItemId, expectedStockItemId)
              )
            );
          expect(Number(receivedStock.quantity)).toBe(expectedQty);
          expect(Number(receivedStock.totalValue)).toBe(Number(finalInventory));
          if (mode !== "direct-git") {
            const { plan } = await loadLinkedPeriodicSuspensionPlanTx(tx, { companyId: erp, receiptId: receipt.id });
            expect(plan).toMatchObject([
              {
                stockItemId: expectedStockItemId,
                quantity: expectedQty.toFixed(3),
                inventoryValue: finalInventory,
                after: { quantity: "0.000", totalValue: "0.00" },
              },
            ]);
            const [unchanged] = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
            expect(unchanged).toEqual(receivedStock);
          }
          await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum IMMEDIATE");
          const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
          const finalBalance = (kind: string, id: number) =>
            final.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
          expect(finalBalance("ledger", purchaseAccount)).toBe(mode === "direct-git" ? "0.00" : expectedCost);
          expect(finalBalance("ledger", inventoryAccountId)).toBe(mode === "direct-git" ? finalInventory : "0.00");
          if (localAccount !== null) expect(finalBalance("ledger", localAccount)).toBe("-20.00");
          expect(finalBalance("ledger", cash)).toBe("-70.00");
          expect(finalBalance("supplier", external)).toBe("0.00");
          expect(finalBalance("supplier", w.partnerSupplierId)).toBe("-" + expectedCost);
          if (freightAccount !== null) expect(finalBalance("ledger", freightAccount)).toBe("-20.00");
          if (operation === "reverse-receive") {
            // Match the production committed historical lifecycle authority: both companies must be authorized.
            await tx.execute(
              sql`SELECT set_config('app.authorized_company_ids',${[properties, erp].sort((a, b) => a - b).join(",")},true)`
            );
            const actor = { userId: w.userId, reason: "Correct same-day omitted charges" };
            const day = receiptInput.postingDate;
            const hold = {
              companyId: erp,
              receiptId: posted.receiptId,
              expectedPostingDate: day,
              businessDate: day,
              actor,
            };
            await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 1, action: "suspend" });
            await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 2, action: "restore" });
            const reversal = {
              companyId: erp,
              receiptId: posted.receiptId,
              expectedVersion: 3,
              expectedPostingDate: day,
              businessDay: day,
              actor,
              confirmedErroneousCharges: true,
            };
            await expect(
              reversePeriodicLinkedReceiptTx(tx, { ...reversal, confirmedErroneousCharges: false })
            ).rejects.toThrow();
            expect(await reversePeriodicLinkedReceiptTx(tx, reversal)).toMatchObject({
              state: "reversed",
              reversed: true,
            });
            await expect(holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 4, action: "restore" })).rejects.toThrow();
            const afterReverse = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
            expect(afterReverse[0]).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
            const reversedBooks = await collectCutoverCompanyControls(tx, erp, day);
            expect(
              reversedBooks.ledger.find((l) => l.kind === "ledger" && l.id === localAccount)?.historicalBaseClosing ??
                "0.00"
            ).toBe("0.00");
            // The receipt-sum guards are DEFERRABLE INITIALLY DEFERRED and only balance once a
            // receipt and all its items are present; production satisfies them at commit. The
            // earlier SET CONSTRAINTS ... IMMEDIATE forces every later write to check per row, so
            // the corrected receipt (row first, items next) would trip the guard mid-insert. Defer
            // across the replacement as a commit would, then re-assert IMMEDIATE to prove the final
            // receipt+items still reconcile exactly.
            await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum DEFERRED");
            const replacement = await rehearseHistoricalLinkedReceiptTx(
              tx,
              {
                ...receiptInput,
                requestKey: w.tag + "-corrected-receipt",
                allowStockVariance: true,
                localCharges: [
                  ...(receiptInput.localCharges ?? []),
                  {
                    kind: "additional",
                    description: "Missed handling",
                    amount: "5.00",
                    creditAccountId: defined(localAccount, "localAccount"),
                  },
                ],
              },
              receiver,
              verifiedTrade
            );
            await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum IMMEDIATE");
            expect(replacement.receiptId).not.toBe(posted.receiptId);
            expect(replacement).toMatchObject({
              localChargeTotal: "25.00",
              inventoryValue: (Number(expectedCost) + 25).toFixed(2),
            });
            await assertTransactionCompanyScope(tx, erp);
            const updated = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
            expect(updated[0]).toMatchObject({
              quantity: receivedStock.quantity,
              totalValue: (Number(expectedCost) + 25).toFixed(2),
            });
            const payments = await w.q<{ optional: boolean; generation: string }>(
              `SELECT v.optional,c.receipt_generation AS generation
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=$1 ORDER BY c.receipt_generation,c.position`,
              [trade.tradeId]
            );
            expect(payments).toEqual([
              { optional: true, generation: "" },
              { optional: true, generation: "" },
              ...Array(3).fill({ optional: false, generation: w.tag + "-corrected-receipt" }),
            ]);
            await assertOriginalVoucherEvidence(tx, baseline, ids);
            return;
          }
          expect(await rehearseHistoricalLinkedReceiptTx(tx, receiptInput, receiver, verifiedTrade)).toMatchObject({
            receiptId: posted.receiptId,
            replayed: true,
          });
          await expect(
            rehearseHistoricalLinkedReceiptTx(
              tx,
              { ...receiptInput, reason: "Changed receipt reason" },
              receiver,
              verifiedTrade
            )
          ).rejects.toThrow();
          if (localAccount !== null)
            await expect(
              rehearseHistoricalLinkedReceiptTx(
                tx,
                {
                  ...receiptInput,
                  localCharges: [
                    { kind: "duties", description: "Changed", amount: "21.00", creditAccountId: localAccount },
                  ],
                },
                receiver,
                verifiedTrade
              )
            ).rejects.toThrow();
          const dependencies = bindLinkedReceiptCorrectionAdapters(tx);
          const correctionActor = { userId: w.userId, reason: "Disposable verified linked receipt correction" };
          const suspended = await applyInitialLinkedReceiptCorrectionTx(
            tx,
            {
              companyId: erp,
              receiptId: receipt.id,
              expectedVersion: 1,
              expectedPostingDate: "2026-06-20",
              action: "suspend",
              correctionDate: "2026-06-21",
              actor: correctionActor,
            },
            dependencies
          );
          expect(suspended).toMatchObject({ state: "suspended", version: 2 });
          expect(suspended.journals).toHaveLength(Number(mode === "direct-git") + (localAccount !== null ? 2 : 0));
          const afterSuspend = await tx
            .select()
            .from(inventory)
            .where(
              and(
                eq(inventory.companyId, erp),
                eq(inventory.locationId, locationId),
                eq(inventory.stockItemId, expectedStockItemId)
              )
            );
          expect(afterSuspend).toHaveLength(0);
          const restored = await restoreLinkedReceiptTx(
            tx,
            {
              companyId: erp,
              receiptId: receipt.id,
              expectedVersion: 2,
              postingDate: "2026-06-22",
              actor: correctionActor,
            },
            dependencies
          );
          expect(restored).toMatchObject({ state: "active", postingDate: "2026-06-22" });
          expect(restored.journals).toHaveLength(suspended.journals.length);
          const afterRestore = await tx
            .select()
            .from(inventory)
            .where(
              and(
                eq(inventory.companyId, erp),
                eq(inventory.locationId, locationId),
                eq(inventory.stockItemId, expectedStockItemId)
              )
            );
          expect(afterRestore[0]).toMatchObject({
            quantity: receivedStock.quantity,
            totalValue: receivedStock.totalValue,
            averageRate: receivedStock.averageRate,
          });
          await assertOriginalVoucherEvidence(tx, baseline, ids);
        });
      });
    },
    120000
  );
});
