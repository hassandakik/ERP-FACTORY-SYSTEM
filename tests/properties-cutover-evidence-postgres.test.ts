import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { collectCutoverDocuments } from "../server/services/intercompany/capture-cutover-baseline/collectCutoverDocuments";
import { collectCutoverCompanyControls } from "../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "../server/services/intercompany/capture-cutover-baseline/analyzeCutoverEvidence";
import { auditDigest } from "../server/services/intercompany/payment-core/cutoverAuditCore";

describe("Properties phase 2 database evidence", () => {
  it("captures supplier history in the original posting company, links the historical parent, and does not post anything", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const source = w.destinationCompanyId;
      const properties = w.sourceCompanyId;
      const external = await w.supplier(source, "OLD", "Existing external supplier");
      const expense = await w.ledger(source, "PUR", "Expense");
      const bank = await w.ledger(source, "CASH", "Asset");
      const oldParent = await w.company("H", "erp");
      const oldParentLedger = await w.ledger(oldParent, "LEG", "Asset");
      const oldParentSupplier = await w.supplier(oldParent, "LEGEXT", "Legacy external supplier");
      const containerId = await w.one(
        "INSERT INTO containers (company_id, container_number, supplier_id, import_date, status, items_total, charges_total, grand_total) VALUES ($1,$2,$3,'2026-06-01','OTW',100,0,100) RETURNING id",
        [source, w.tag + "OTW", external]
      );
      const addVoucher = (companyId: number, name: string, kind: string, amount: string) =>
        w.one(
          "INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1,$2,$3,'2026-06-01',$4) RETURNING id",
          [companyId, w.tag + name, kind, amount]
        );
      const purchase = await addVoucher(source, "LEGPO", "Purchase", "100.00");
      await w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,100,0)",
        [purchase, expense]
      );
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,100)", [
        purchase,
        external,
      ]);
      const payment = await addVoucher(source, "LEGPAY", "Payment", "70.00");
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,70,0)", [
        payment,
        external,
      ]);
      await w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,70)",
        [payment, bank]
      );
      const poNumber = w.tag + "LEGACY";
      const poId = await w.one(
        "INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status) VALUES($1,$2,$3,$4,$5,100,'Open') RETURNING id",
        [source, containerId, external, purchase, poNumber]
      );
      await w.q(
        "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Bales',1,100,100)",
        [poId, w.stockItemId]
      );
      const parentVoucher = await addVoucher(oldParent, "LEGPARENT", "Journal", "100.00");
      await w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,100,0)",
        [parentVoucher, oldParentLedger]
      );
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,100)", [
        parentVoucher,
        oldParentSupplier,
      ]);
      const marker = `${source}:${poNumber}:parent-intercompany`;
      await w.q(
        "INSERT INTO accounting_posting_requests(company_id,idempotency_key,source_type,source_id,request_fingerprint,voucher_id) VALUES($1,$2,'po-import',$3,repeat('a',64),$4)",
        [oldParent, "infra:po-import:" + marker, marker, parentVoucher]
      );
      const ids = [source, properties, oldParent].sort((a, b) => a - b);
      const count = async () =>
        (
          await w.q<{ n: string }>("SELECT count(*)::text AS n FROM vouchers WHERE company_id = ANY($1::int[])", [ids])
        )[0].n;
      const before = await count();
      const load = () =>
        db.transaction(async (tx) => {
          const documents = await collectCutoverDocuments(tx, {
            erpCompanyId: source,
            propertiesCompanyId: properties,
            allCompanyIds: ids,
            relatedCompanyIds: [source, properties],
          });
          const controls = [];
          for (const companyId of ids) controls.push(await collectCutoverCompanyControls(tx, companyId, "2026-06-02"));
          const analysis = analyzeCutoverEvidence({
            documents,
            controls,
            erpCompanyId: source,
            propertiesCompanyId: properties,
            asOf: "2026-06-02",
          });
          return { documents, controls, analysis };
        });
      const baseline = await load();
      expect(baseline.analysis.supplierRows.find((s) => s.supplierId === external)).toMatchObject({ total: "-30.00" });
      expect(baseline.analysis.parentLinks.find((p) => p.poId === poId)).toMatchObject({
        status: "recorded",
        originalParentCompanyId: oldParent,
        parentVoucherId: parentVoucher,
      });
      expect(baseline.analysis.containers.find((c) => c.containerId === containerId)?.scope).toBe("otw-review");
      expect(baseline.documents.entries.filter((e) => e.voucherId === payment)).toHaveLength(2);
      expect(
        baseline.analysis.issues.filter((i) => i.supplierId === external && i.code === "supplier-balance-mismatch")
      ).toEqual([]);
      expect(auditDigest(await load())).toBe(auditDigest(baseline));
      expect(await count()).toBe(before);
    });
  });

  it("selects vouchers by legacy number, document or supplier, with the reversals and originals of each", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const erp = w.destinationCompanyId;
      const properties = w.sourceCompanyId;
      const external = await w.supplier(properties, "EXT2", "External supplier");
      const erpSupplier = await w.supplier(erp, "EXT3", "ERP supplier");
      const containerId = await w.one(
        "INSERT INTO containers (company_id, container_number, supplier_id, import_date) VALUES ($1,$2,$3,'2026-06-01') RETURNING id",
        [properties, `${w.tag}C2`, external]
      );
      const poNumber = `${w.tag}PO2`;
      const poId = await w.one(
        "INSERT INTO purchase_orders(company_id,container_id,supplier_id,po_number) VALUES($1,$2,$3,$4) RETURNING id",
        [properties, containerId, external, poNumber]
      );
      const voucher = (companyId: number, number: string, reversalOf: number | null = null) =>
        w.one(
          "INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, reversal_of_voucher_id) VALUES ($1,$2,'Journal','2026-06-01',10,$3) RETURNING id",
          [companyId, number, reversalOf]
        );
      const byNumber = [
        await voucher(erp, `IC-${properties}-${poNumber}-1`),
        await voucher(erp, `IC-${poNumber}-1`),
        await voucher(erp, `INTERCO-PARENT-${poNumber}-1`),
        await voucher(erp, `INTERCO-${poNumber}-1`),
        await voucher(properties, `GIT-PO-${poId}`),
        await voucher(properties, `STOCK-IN-${containerId}`),
        await voucher(properties, `STOCK-IN-${containerId}-2`),
      ];
      const reversal = await voucher(erp, `${w.tag}-REV`, byNumber[0]);
      const original = await voucher(erp, `${w.tag}-ORIGINAL`);
      const taggedReversal = await voucher(erp, `${w.tag}-TAGGED`, original);
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,10,0)", [
        taggedReversal,
        erpSupplier,
      ]);
      const unrelated = [
        await voucher(erp, `INTERCO-${w.tag}OTHER-1`),
        await voucher(properties, `IC-${poNumber}-2`),
        await voucher(erp, `GIT-PO-${poId}0`),
        await voucher(properties, `STOCK-IN-${containerId}0`),
        await voucher(erp, `${w.tag}-PLAIN`),
      ];
      const documents = await db.transaction((tx) =>
        collectCutoverDocuments(tx, {
          erpCompanyId: erp,
          propertiesCompanyId: properties,
          allCompanyIds: [erp, properties],
          relatedCompanyIds: [erp, properties],
        })
      );
      const selected = documents.voucherRows.map((row) => row.id);
      expect(selected).toEqual([...byNumber, reversal, original, taggedReversal]);
      expect(selected.filter((id) => unrelated.includes(id))).toEqual([]);
    });
  });
});
