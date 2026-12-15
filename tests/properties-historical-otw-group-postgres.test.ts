import {
  buildPhase2ParentReview,
  buildPhase2SupplierReview,
  buildPhase2CreditReview,
} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import { describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import {
  companies,
  poLineItems,
  purchaseOrders,
  propertiesPurchasingEnrollments,
  propertiesCutoverReportingPairs,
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
import { preparePropertiesParentCutoverPlan } from "../server/services/intercompany/prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import { applyPropertiesParentCutoverRehearsalTx } from "../server/services/intercompany/payment-core/propertiesParentCutoverRehearsal";
import { consolidatedAccountingReport } from "../server/services/accounting/group-consolidation/groupConsolidationService";
import { applyHistoricalOtwRehearsalTx } from "../server/services/intercompany/payment-core/applyHistoricalOtwRehearsalTx";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import {
  compactPropertiesCutoverBaseline,
  prepareQuickPropertiesCutoverPlans,
} from "../server/services/intercompany/historical-otw-conversion/historicalOtwConversionService";
import { defined } from "@shared/defined";

describe("Historical group OTW rollback-only rehearsal", () => {
  it.each(["conversion", "parent-switch"] as const)(
    "centralizes one creditor once and preserves original identities (%s)",
    async (operation) => {
      await withRolledBackPool(async (client) => {
        const w = await createIntercompanyTradeWorld(client);
        const properties = w.sourceCompanyId,
          erp = w.destinationCompanyId,
          asOf = "2026-06-02";
        const child = await w.company("C", "erp");
        const partner = operation === "parent-switch" ? await w.company("SP", "supplier_partner") : null;
        if (partner !== null) {
          await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [erp, partner]);
          await w.q(
            "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [String(erp)]
          );
        }
        await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [erp, child]);
        await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Owner')", [w.userId, child]);
        const creditor = await w.supplier(erp, "HIST-EXT", "Historical group creditor");
        const childPartner = await w.supplier(child, "PARTNER", w.sourceName);
        const cash = await w.ledger(erp, "HIST-CASH", "Cash");
        const rootReceivable = await w.ledger(erp, "HIST-CHILD", "Asset");
        const childCredit = await w.ledger(child, "HIST-PARENT", "Liability");
        const freight = await w.ledger(erp, "HIST-FREIGHT", "Liability");
        const purchases = (companyId: number) =>
          w.one(
            "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id",
            [companyId]
          );
        const rootPurchases = await purchases(erp),
          childPurchases = await purchases(child);
        await w.q("UPDATE company_settings SET parent_credit_account_id=$2 WHERE company_id=$1", [child, childCredit]);
        await w.q(
          "INSERT INTO company_settings(company_id,parent_credit_account_id) SELECT $1,$2 WHERE NOT EXISTS(SELECT 1 FROM company_settings WHERE company_id=$1)",
          [child, childCredit]
        );
        await w.q(
          "INSERT INTO intercompany_account_links(source_company_id,source_ledger_account_id,dest_company_id,dest_ledger_account_id,label,active) VALUES($1,$2,$3,$4,'Original verified parent and child credit',true)",
          [erp, rootReceivable, child, childCredit]
        );
        const childGit = await w.ledger(child, "GIT", "Asset");
        const childPayable = await w.ledger(child, "AP", "Liability");
        const propertiesChildReceivable = await w.ledger(properties, "CHILD-AR", "Asset");
        await w.q(
          `INSERT INTO intercompany_relationship_policies(source_company_id,destination_company_id,relationship_type,trade_enabled,base_currency,destination_supplier_id,source_receivable_account_id,destination_payable_account_id,source_sales_account_id,source_purchase_account_id,source_cost_account_id,source_charge_accrual_account_id,destination_git_account_id)
        VALUES($1,$2,'container_trade',true,'USD',$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            properties,
            child,
            childPartner,
            propertiesChildReceivable,
            childPayable,
            w.accounts.sourceSalesAccountId,
            w.accounts.sourcePurchaseAccountId,
            w.accounts.sourceCostAccountId,
            w.accounts.sourceChargeAccrualAccountId,
            childGit,
          ]
        );
        const childStock = await w.one(
          "INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,code,name,uom FROM stock_items WHERE id=$2 RETURNING id",
          [child, w.stockItemId]
        );
        const voucher = (companyId: number, number: string, type: string, total: number) =>
          w.one(
            "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,$3,'2026-06-01',$4) RETURNING id",
            [companyId, number, type, total]
          );
        const leg = (v: number, account: number | null, supplier: number | null, dr: number, cr: number) =>
          w.q(
            "INSERT INTO voucher_entries(voucher_id,ledger_account_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,$3,$4,$5)",
            [v, account, supplier, dr, cr]
          );
        const makePo = async (
          companyId: number,
          suffix: string,
          stockId: number,
          goods: number,
          charge: number,
          account: number,
          creditLedger: number | null
        ) => {
          const gross = goods + charge,
            number = w.tag + suffix;
          const containerId = await w.one(
            "INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',$4,$5,$6) RETURNING id",
            [companyId, number, creditor, goods, charge, gross]
          );
          const local = await voucher(companyId, number + "-PV", "Purchase", gross);
          await leg(local, account, null, gross, 0);
          await leg(local, creditLedger, creditLedger === null ? creditor : null, 0, gross);
          const poId = await w.one(
            "INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status,freight,freight_paid_by,freight_parent_account_id) VALUES($1,$2,$3,$4,$5,$6,'Open',$7,$8,$9) RETURNING id",
            [
              companyId,
              containerId,
              creditor,
              local,
              number,
              goods,
              charge,
              charge ? "parent" : "supplier",
              charge ? freight : null,
            ]
          );
          const lineId = await w.one(
            "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,$3,1,$4,$4) RETURNING id",
            [poId, stockId, "Original " + suffix + " description", goods]
          );
          if (charge)
            await w.q("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',$2)", [
              containerId,
              charge,
            ]);
          return { containerId, poId, lineId, number, local };
        };
        const rootPo = await makePo(erp, "ROOT", w.stockItemId, 100, 0, rootPurchases, null);
        const childPo = await makePo(child, "CHILD", childStock, 130, 20, childPurchases, childCredit);
        // Received historical POs can still be Open. Their original physical
        // container, PO and lines must not follow the OTW transfer.
        const historicalContainer = await w.one(
          "INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,offload_date,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-05-01','OFFLOADED','2026-05-02',1,0,1) RETURNING id",
          [erp, w.tag + "RECEIVED", creditor]
        );
        const historicalPo = await w.one(
          "INSERT INTO purchase_orders(company_id,container_id,supplier_id,po_number,items_total,status) VALUES($1,$2,$3,$4,1,'Open') RETURNING id",
          [erp, historicalContainer, creditor, w.tag + "RECEIVED"]
        );
        const historicalLine = await w.one(
          "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Received original description',1,1,1) RETURNING id",
          [historicalPo, w.stockItemId]
        );
        const readProtected = () =>
          w.q(
            "SELECT to_jsonb(c) AS container,to_jsonb(p) AS po,to_jsonb(l) AS line FROM containers c JOIN purchase_orders p ON p.container_id=c.id JOIN po_line_items l ON l.po_id=p.id WHERE c.id=$1 AND p.id=$2 AND l.id=$3",
            [historicalContainer, historicalPo, historicalLine]
          );
        const protectedOriginal = await readProtected();
        expect(protectedOriginal).toHaveLength(1);
        const parentJournal = await voucher(erp, "IC-" + child + "-" + childPo.number + "-123", "Journal", 150);
        await w.q("UPDATE vouchers SET description=$1 WHERE id=$2", [
          childPo.number + " original container",
          parentJournal,
        ]);
        await leg(parentJournal, rootReceivable, null, 150, 0);
        await leg(parentJournal, null, creditor, 0, 130);
        await leg(parentJournal, freight, null, 0, 20);
        const payment = await voucher(erp, w.tag + "PAY", "Payment", 70);
        await leg(payment, null, creditor, 70, 0);
        await leg(payment, cash, null, 0, 70);
        const ids =
          operation === "parent-switch"
            ? (await w.q<{ id: number }>("SELECT id FROM companies ORDER BY id")).map((r) => r.id)
            : [properties, erp, child].sort((a, b) => a - b);
        const relatedIds = [properties, erp, child, ...(partner === null ? [] : [partner])].sort((a, b) => a - b);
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
            relatedCompanyIds: relatedIds,
          });
          const controls = [];
          for (const companyId of ids) {
            await assertTransactionCompanyScope(tx, companyId);
            controls.push(await collectCutoverCompanyControls(tx, companyId, asOf));
          }
          await assertTransactionCompanyScope(tx, properties);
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
              formerChildren: [{ id: child, type: "erp", active: true }],
              manualApprovalRequired: true,
            },
            postingAuthorized: false,
          };
          const baseline: CutoverBaseline = { digest: auditDigest(data), data };
          const request: HistoricalOtwRequest = {
            baselineDigest: baseline.digest,
            postingDate: asOf,
            reason: "Verified historical group rehearsal",
            mappings: [
              {
                sourceSupplierId: creditor,
                action: "create",
                targetSupplierId: null,
                evidence: "Verified original group creditor",
              },
              ...(operation === "parent-switch"
                ? [
                    {
                      sourceSupplierId: w.partnerSupplierId,
                      action: "hold" as const,
                      targetSupplierId: null,
                      evidence: "Existing internal Properties resale supplier",
                    },
                  ]
                : []),
            ],
            fullGroup: operation === "parent-switch",
            containerIds: [rootPo.containerId, childPo.containerId],
            confirmations: [
              { containerId: rootPo.containerId, cost: "100.00", evidence: "Original invoice confirmed" },
              {
                containerId: childPo.containerId,
                cost: "150.00",
                evidence: "Original invoice and freight confirmed",
                parentProof: {
                  voucherId: parentJournal,
                  receivableAccountId: rootReceivable,
                  evidence: "Reviewed original parent journal and matching credit ledger",
                },
              },
            ],
          };
          const unapproved = prepareHistoricalOtwPlan(baseline, {
            ...request,
            confirmations: request.confirmations.map(({ parentProof: _proof, ...c }) => c),
          });
          expect(unapproved.data.rows.find((r) => r.containerId === childPo.containerId)?.heldReasons).toContain(
            "original-parent-journal-and-account-confirmation-required"
          );
          const plan = prepareHistoricalOtwPlan(baseline, request);
          expect(plan.data.rows.map((r) => r.heldReasons)).toEqual([[], []]);
          expect(plan.data.landedTotal).toBe("250.00");
          const receivedSelection = prepareHistoricalOtwPlan(baseline, {
            ...request,
            containerIds: [...request.containerIds, historicalContainer],
            confirmations: [
              ...request.confirmations,
              { containerId: historicalContainer, cost: "1.00", evidence: "Historical received record" },
            ],
          });
          expect(receivedSelection.data.rows.find((r) => r.containerId === historicalContainer)?.heldReasons).toContain(
            "not-owned-unreceived-otw"
          );
          expect(receivedSelection.data.readyContainerIds).not.toContain(historicalContainer);
          if (operation === "parent-switch") {
            // Seed POs represent committed pre-cutover records. Drain their
            // deferred events BEFORE creating enrollment in the rehearsal.
            await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
            await tx.execute(sql.raw("SET CONSTRAINTS ALL DEFERRED"));
            const parent = {
              baselineDigest: baseline.digest,
              childDecisions: [
                { companyId: child, action: "reparent" as const, evidence: "Reviewed ERP destination" },
                {
                  companyId: defined(partner, "partner"),
                  action: "keep" as const,
                  evidence: "Keep unrelated supplier partner separate",
                },
              ],
              legacyCredits: [
                {
                  companyId: child,
                  formerParentReceivableAccountId: rootReceivable,
                  evidence: "Original verified parent and child credit pair",
                },
              ],
            };
            const parentPlan = preparePropertiesParentCutoverPlan(baseline, parent);
            expect(parentPlan.data.heldReasons).toEqual([]);
            const compact = compactPropertiesCutoverBaseline(baseline);
            expect(compact.digest).toBe(baseline.digest);
            expect(compact.data.containers.map((c) => c.containerId).sort((a, b) => a - b)).toEqual(
              [rootPo.containerId, childPo.containerId].sort((a, b) => a - b)
            );
            expect(compact.data.summary.landedTotal).toBe("250.00");
            expect(compact.data).not.toHaveProperty("documents");
            const quick = prepareQuickPropertiesCutoverPlans(
              baseline,
              {
                propertiesCompanyId: properties,
                erpCompanyId: erp,
                asOf,
                userId: w.userId,
                role: "Developer",
                parent,
                otw: request,
                reviewEvidence: "Reviewed exact fixture supplier and original journal evidence",
              },
              [],
              []
            );
            expect(quick).toMatchObject({
              baselineDigest: baseline.digest,
              otwDigest: plan.digest,
              parentDigest: parentPlan.digest,
              heldContainers: [],
              parentHolds: parentPlan.data.tradingSetup.data.heldReasons,
              groupHolds: [],
              heldSupplierIds: [],
              postingAuthorized: false,
            });
            expect(() =>
              prepareQuickPropertiesCutoverPlans(
                baseline,
                {
                  propertiesCompanyId: properties,
                  erpCompanyId: erp,
                  asOf,
                  userId: w.userId,
                  role: "Developer",
                  parent,
                  otw: { ...request, baselineDigest: "0".repeat(64) },
                  reviewEvidence: "Reviewed original documents",
                },
                [],
                []
              )
            ).toThrow(/evidence changed/i);
            const trusted = createTenantDatabaseScope(properties, ids, "authorized-companies");
            expect(trusted.authorizedCompanyIds).not.toContain(properties);
            // Match the live request's tenant scope, including the omission of
            // the original primary company. Do not disable RLS or its triggers.
            await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','off',true),
            set_config('app.current_company_id',${String(properties)},true),
            set_config('app.authorized_company_ids',${trusted.authorizedCompanyIds.join(",")},true)`);
            const result = await runWithDatabaseScopeRuntimeContext(trusted, () =>
              applyPropertiesParentCutoverRehearsalTx(
                tx,
                baseline,
                { parent, otw: request, expectedParentDigest: parentPlan.digest, expectedOtwDigest: plan.digest },
                { userId: w.userId, username: "group-rehearsal", role: "Developer" }
              )
            );
            const scope = await tx.execute<{ authorized: string; maintenance: string }>(
              sql`SELECT current_setting('app.authorized_company_ids',true) AS authorized,current_setting('app.company_scope_maintenance',true) AS maintenance`
            );
            expect(
              scope.rows[0].authorized
                .split(",")
                .map(Number)
                .sort((a, b) => a - b)
            ).toEqual(ids.slice().sort((a, b) => a - b));
            expect(scope.rows[0].maintenance).toBe("off");
            // Execute all deferred integrity triggers while the enrolled state
            // exists: converted original PO UPDATEs must not become forbidden new POs.
            await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
            expect(result.convertedContainers).toBe(2);
            await assertTransactionCompanyScope(tx, erp);
            expect(await readProtected()).toEqual(protectedOriginal);
            await assertTransactionCompanyScope(tx, properties);
            expect(result.reportingWorkpaper.allPairsMatched).toBe(true);
            expect(result.reportingWorkpaper.rows).toHaveLength(7);
            const enrolled = await tx
              .select()
              .from(propertiesPurchasingEnrollments)
              .where(eq(propertiesPurchasingEnrollments.propertiesCompanyId, properties));
            expect(enrolled.map((e) => e.erpCompanyId).sort((a, b) => a - b)).toEqual(
              [erp, child].sort((a, b) => a - b)
            );
            const registry = await tx
              .select()
              .from(propertiesCutoverReportingPairs)
              .where(inArray(propertiesCutoverReportingPairs.erpCompanyId, [erp, child]));
            expect(registry.filter((p) => p.pairKind === "resale")).toHaveLength(2);
            const [kept] = await tx
              .select()
              .from(companies)
              .where(eq(companies.id, defined(partner, "partner")));
            expect(kept.parentCompanyId).toBe(erp);
            // Rejected bypasses must roll back to savepoints, not abort the
            // surrounding disposable accounting verification. Drizzle wraps the SQL
            // error; require the specific PostgreSQL guard cause, not any INSERT failure.
            await assertTransactionCompanyScope(tx, erp);
            await expect(
              tx.transaction(async (nested) => {
                await nested.execute(
                  sql`INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES(${erp},${w.tag + "BYPASS"},${w.partnerSupplierId},${asOf},'OTW',10,0,10)`
                );
              })
            ).rejects.toMatchObject({
              cause: {
                code: "P0001",
                message:
                  "External container purchases must originate in Properties (verified Factory receipt exception only)",
                where: expect.stringContaining("properties_guard_new_container()"),
              },
            });
            await expect(
              tx.transaction(async (nested) => {
                await nested.execute(sql`INSERT INTO factory_dispatch_erp_po_receipts(erp_company_id,factory_company_id,factory_order_id,factory_dispatch_id,po_number,container_number,supplier_id,supplier_code,file_hash,payload_fingerprint,invoice_total,file_name,created_by_user_id)
              VALUES(${erp},${partner},1,99999999,${"FDPO-" + partner + "-1-99999999"},${"FD-" + partner + "-1-99999999"},${w.partnerSupplierId},'PARTNER',repeat('a',64),repeat('b',64),10,'fake.xlsx',${w.userId})`);
              })
            ).rejects.toMatchObject({
              cause: {
                code: "P0001",
                message: "Enrolled Factory receipt requires the original posted export and exact authorized target",
                where: expect.stringContaining("properties_verify_factory_reservation()"),
              },
            });
            await assertTransactionCompanyScope(tx, properties);
            const report = await consolidatedAccountingReport({
              asOfDate: asOf,
              fromDate: "2026-01-01",
              selectedCompanyIds: [properties, erp, child],
              allowedCompanyIds: new Set(ids),
            });
            const exact = report.pairs.filter((p) => p.exactPairKey);
            expect(exact).toHaveLength(7);
            expect(exact.every((p) => p.status === "matched" && p.differenceUsd === "0.00")).toBe(true);
            expect(
              report.eliminations
                .filter((e) => e.exactPairKind === "resale")
                .reduce((n, e) => n + Number(e.amountUsd), 0)
            ).toBe(250);
            await assertOriginalVoucherEvidence(tx, baseline, ids);
            return;
          }
          const result = await applyHistoricalOtwRehearsalTx(tx, baseline, request, plan.digest, {
            userId: w.userId,
            username: "group-rehearsal",
            role: "Developer",
          });
          expect(result.results.map((r) => r.destinationPoId)).toEqual([rootPo.poId, childPo.poId]);
          expect(result.protectedHistory.unchanged).toBe(true);
          await assertTransactionCompanyScope(tx, erp);
          expect(await readProtected()).toEqual(protectedOriginal);
          await assertTransactionCompanyScope(tx, properties);
          expect(result.supplierResults.results).toHaveLength(1);
          expect(result.supplierResults.signedTransferTotal).toBe("-160.00");
          await assertOriginalVoucherEvidence(tx, baseline, ids);
          const after: Awaited<ReturnType<typeof collectCutoverCompanyControls>>[] = [];
          for (const companyId of ids) after.push(await collectCutoverCompanyControls(tx, companyId, asOf));
          const get = (companyId: number, kind: string, id: number) =>
            after.find((c) => c.companyId === companyId)?.ledger.find((r) => r.kind === kind && r.id === id)
              ?.historicalBaseClosing;
          expect(get(erp, "supplier", creditor)).toBe("0.00");
          expect(get(properties, "supplier", result.supplierResults.results[0].targetSupplierId)).toBe("-160.00");
          expect(get(erp, "ledger", cash)).toBe("-70.00");
          expect(get(erp, "ledger", rootReceivable)).toBe("150.00");
          expect(get(child, "ledger", childCredit)).toBe("-150.00");
          expect(get(erp, "ledger", freight)).toBe("-20.00");
          expect(get(erp, "ledger", rootPurchases)).toBe("100.00");
          expect(get(child, "ledger", childPurchases)).toBe("150.00");
          expect(get(child, "ledger", childGit) ?? "0.00").toBe("0.00");
          expect(get(child, "supplier", childPartner)).toBe("-150.00");
          await assertTransactionCompanyScope(tx, properties);
          const linkedLines = await tx
            .select()
            .from(poLineItems)
            .where(
              inArray(
                poLineItems.poId,
                result.results.map((r) => r.sourcePoId)
              )
            )
            .orderBy(poLineItems.id);
          expect(linkedLines).toHaveLength(2);
          expect(new Set(linkedLines.map((l) => l.stockItemId)).size).toBe(1);
          expect(linkedLines.map((l) => l.itemName)).toEqual([
            "Original ROOT description",
            "Original CHILD description",
          ]);
          for (const [companyId, po] of [
            [erp, rootPo],
            [child, childPo],
          ] as const) {
            await assertTransactionCompanyScope(tx, companyId);
            const [dest] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po.poId));
            const [line] = await tx.select().from(poLineItems).where(eq(poLineItems.id, po.lineId));
            expect(dest.id).toBe(po.poId);
            expect(line.poId).toBe(po.poId);
          }
        });
      });
    },
    120000
  );
});
