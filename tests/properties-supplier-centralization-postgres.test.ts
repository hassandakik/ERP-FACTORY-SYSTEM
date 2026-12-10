import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { collectCutoverDocuments } from "../server/services/intercompany/capture-cutover-baseline/collectCutoverDocuments";
import { collectCutoverCompanyControls } from "../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "../server/services/intercompany/capture-cutover-baseline/analyzeCutoverEvidence";
import {
  prepareSupplierTransferPlan,
  type CutoverBaseline,
} from "../server/services/intercompany/payment-core/supplierTransferPlan";
import { auditDigest, BASELINE_VERSION } from "../server/services/intercompany/payment-core/cutoverAuditCore";
import { applySupplierTransferRehearsalTx } from "../server/services/intercompany/payment-core/applySupplierTransferRehearsalTx";
import {
  previouslyTransferredSupplierIds,
  SUPPLIER_HISTORY_EVENT,
} from "../server/services/intercompany/payment-core/supplierHistoryEvidence";
import {
  buildPhase2ParentReview,
  buildPhase2SupplierReview,
  buildPhase2CreditReview,
} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import { companies, intercompanyAuditEvents, propertiesSupplierAliases } from "@shared/schema";
import { inArray, eq, and } from "drizzle-orm";

describe("Properties supplier centralization disposable database rehearsal", () => {
  it("conserves paid supplier balance, zero and advance histories and refuses a second transfer", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const source = w.destinationCompanyId,
        target = w.sourceCompanyId;
      const creditor = await w.supplier(source, "OLD", "Old creditor");
      const advance = await w.supplier(source, "ADV", "Advance supplier");
      const zero = await w.supplier(source, "ZERO", "Settled supplier");
      const targetSupplier = await w.supplier(target, "MATCH", "Old creditor");
      const expense = await w.ledger(source, "PUR", "Expense");
      const cash = await w.ledger(source, "CASH", "Cash");
      const date = "2026-06-02";
      const voucher = async (suffix: string, type: string, supplierId: number, amount: string, debit: boolean) => {
        const id = await w.one(
          "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,$3,'2026-06-01',$4) RETURNING id",
          [source, w.tag + suffix, type, amount]
        );
        await w.q(
          "INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,$3,$4)",
          [id, supplierId, debit ? amount : "0", debit ? "0" : amount]
        );
        await w.q(
          "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,$3,$4)",
          [id, debit ? cash : expense, debit ? "0" : amount, debit ? amount : "0"]
        );
        return id;
      };
      const purchase = await voucher("P1", "Purchase", creditor, "100.00", false);
      const payment = await voucher("P2", "Payment", creditor, "70.00", true);
      await voucher("A1", "Payment", advance, "15.50", true);
      await voucher("Z1", "Purchase", zero, "25.00", false);
      await voucher("Z2", "Payment", zero, "25.00", true);
      const ids = [source, target].sort((a, b) => a - b);
      const actor = { userId: w.userId, username: "cutover-test", role: "Developer" };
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
          erpCompanyId: source,
          propertiesCompanyId: target,
          allCompanyIds: ids,
          relatedCompanyIds: ids,
        });
        const controls = [];
        for (const companyId of ids) controls.push(await collectCutoverCompanyControls(tx, companyId, date));
        const analysis = analyzeCutoverEvidence({
          documents,
          controls,
          propertiesCompanyId: target,
          erpCompanyId: source,
          asOf: date,
        });
        const parentReview = buildPhase2ParentReview(documents, source, date);
        const supplierReview = buildPhase2SupplierReview(
          documents,
          analysis.supplierRows,
          source,
          target,
          new Map(topology.map((c) => [c.id, c.companyType])),
          analysis.internalSupplierIds,
          new Map(topology.map((c) => [c.id, c.name]))
        );
        const creditReview = buildPhase2CreditReview(
          documents,
          source,
          topology.filter((c) => c.parentCompanyId === source).map((c) => c.id),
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
          propertiesCompanyId: target,
          erpCompanyId: source,
          asOf: date,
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
            newGlobalParentId: target,
            propertiesCurrentParentId: null,
            erpCurrentParentId: null,
            formerChildren: [],
            manualApprovalRequired: true,
          },
          postingAuthorized: false,
        };
        const baseline: CutoverBaseline = { digest: auditDigest(data), data };
        const request = {
          baselineDigest: baseline.digest,
          postingDate: date,
          reason: "Documented test migration",
          mappings: [
            {
              sourceSupplierId: creditor,
              action: "merge" as const,
              targetSupplierId: targetSupplier,
              evidence: "Verified creditor identity",
            },
            {
              sourceSupplierId: advance,
              action: "create" as const,
              targetSupplierId: null,
              evidence: "Verified advance supplier identity",
            },
            {
              sourceSupplierId: zero,
              action: "create" as const,
              targetSupplierId: null,
              evidence: "Verified settled supplier identity",
            },
          ],
        };
        const plan = prepareSupplierTransferPlan(baseline, request);
        expect(plan.data.readySupplierIds).toEqual([creditor, advance, zero].sort((a, b) => a - b));
        const result = await applySupplierTransferRehearsalTx(
          tx,
          baseline,
          request,
          plan.digest,
          [creditor, advance, zero],
          actor
        );
        expect(result.signedTransferTotal).toBe("-14.50");
        expect(result.bridge).toMatchObject({
          sourceClosing: "-14.50",
          propertiesClosing: "14.50",
          difference: "0.00",
        });
        expect(result.projected).toMatchObject({ grossPayables: "30.00", grossAdvances: "15.50", zeroCount: 1 });
        const aliases = await tx
          .select()
          .from(propertiesSupplierAliases)
          .where(eq(propertiesSupplierAliases.sourceCompanyId, source));
        expect(aliases).toHaveLength(3);
        expect(aliases.find((a) => a.sourceSupplierId === zero)).toMatchObject({
          sourceVoucherId: null,
          targetVoucherId: null,
          sourceClearingAccountId: null,
          targetClearingAccountId: null,
        });
        expect(aliases.find((a) => a.sourceSupplierId === creditor)?.targetSupplierId).toBe(targetSupplier);
        expect(result.results.find((row) => row.sourceSupplierId === zero)).toMatchObject({
          sourceVoucherId: null,
          targetVoucherId: null,
        });
        expect(result.results.find((row) => row.sourceSupplierId === creditor)).toMatchObject({
          signedBalance: "-30.00",
          targetSupplierId: targetSupplier,
        });
        expect(await previouslyTransferredSupplierIds(tx, [creditor, advance, zero])).toHaveLength(3);
        const archives = await tx
          .select()
          .from(intercompanyAuditEvents)
          .where(
            and(
              eq(intercompanyAuditEvents.sourceCompanyId, target),
              eq(intercompanyAuditEvents.eventType, SUPPLIER_HISTORY_EVENT)
            )
          );
        const archived = archives.find(
          (event) => (event.payload as { sourceSupplierId: number }).sourceSupplierId === creditor
        );
        const evidence = archived?.payload as {
          history: { originalClosing: string; rows: Array<{ voucherId: number }>; countsInCurrentLedger: boolean };
        };
        expect(evidence.history.originalClosing).toBe("-30.00");
        expect(evidence.history.rows.map((row) => row.voucherId)).toEqual([purchase, payment]);
        expect(evidence.history.countsInCurrentLedger).toBe(false);
        await expect(
          applySupplierTransferRehearsalTx(tx, baseline, request, plan.digest, [creditor], actor)
        ).rejects.toThrow("Reviewed transfer plan changed");
      });
    });
  }, 120000);
});
