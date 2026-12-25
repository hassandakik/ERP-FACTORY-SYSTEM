/**
 * Reading containers bought through the purchasing company: the linked order,
 * the shared freight invoice, the single daybook line of an old import, and
 * the recorded origin of historical stock. Everything is rolled back.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import { withLegacyImportConsolidation } from "../server/services/intercompany/daybook-legacy-import-consolidation/daybookLegacyImportConsolidation";
import { loadKinshasaHistoricalStockProofs } from "../server/services/intercompany/payment-core/kinshasaHistoricalStockProof";
import {
  rehearsePropertiesParentCutover,
  rehearsePropertiesParentCutoverWithProvisioning,
} from "../server/services/intercompany/payment-core/propertiesParentCutoverRehearsal";
import { sharedInvoiceDetail } from "../server/services/intercompany/sharedChargeSync";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import { rowInserter } from "./helpers/insertRow";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

const inWorld = (
  work: (w: IntercompanyTradeWorld) => Promise<void>,
  options: Parameters<typeof createIntercompanyTradeWorld>[1] = {}
) => withRolledBackPool(async (client) => work(await createIntercompanyTradeWorld(client, options)));

describe("purchase order of a linked container", () => {
  it("tells the buyer which linked lines may be edited, and stops after receipt", () =>
    withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "direct-git");
      const { agent } = await signInOwner(t.w, t.seed.erp);
      const [line] = await t.w.q<{ id: number; po: number }>(
        `SELECT l.id, l.po_id AS po FROM po_line_items l
           JOIN intercompany_trades t ON t.destination_po_id = l.po_id WHERE t.id=$1`,
        [t.tradeId]
      );
      const read = () => agent.get(`/api/purchase-orders/${line.po}`);
      const open = await read();
      expect(open.status, open.text).toBe(200);
      expect(open.body.linkedEdit).toMatchObject({
        tradeId: t.tradeId,
        version: await t.version(),
        originKind: "historical-po",
        editable: true,
        additionalCarrierFreightAllowed: false,
        rows: [{ localLineId: line.id }],
      });
      expect(open.body.linkedEdit.freightContext).not.toBeNull();
      await t.receive();
      const received = await read();
      expect(received.status, received.text).toBe(200);
      expect(received.body.linkedEdit).toMatchObject({ tradeId: t.tradeId, editable: false });
    }));

  it("does not remove a payment from the daybook unless it was reversed with its receipt", () =>
    withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "direct-git");
      await t.w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1", [t.w.userId]);
      const { agent } = await signInOwner(t.w, t.seed.erp);
      const payment = (values: Record<string, unknown>) =>
        t.insert("vouchers", {
          company_id: t.seed.erp,
          voucher_type: "Payment",
          voucher_date: "2026-06-20",
          total_amount: "5.00",
          ...values,
        });
      const live = await payment({ voucher_number: `${t.w.tag}-LIVE` });
      const held = await payment({
        voucher_number: `${t.w.tag}-HELD`,
        optional: true,
        source_module: "INTERCOMPANY_CONTAINER",
      });
      const remove = (id: number) => agent.delete(`/api/vouchers/${id}`).query({ daybook: "1" });
      const refusedLive = await remove(live);
      expect(refusedLive.status, refusedLive.text).toBe(409);
      expect(refusedLive.body.message).toBe("Payment unavailable for Daybook removal. Refresh and review.");
      const refusedHeld = await remove(held);
      expect(refusedHeld.status, refusedHeld.text).toBe(409);
      expect(refusedHeld.body.message).toContain("No removable reversed payment found");
      const kept = await t.w.q("SELECT id FROM vouchers WHERE id = ANY($1) AND deleted_at IS NULL", [[live, held]]);
      expect(kept).toHaveLength(2);
    }));
});

describe("shared freight invoice", () => {
  async function invoice(w: IntercompanyTradeWorld, tradeId: number, confirmed = true) {
    const id = await rowInserter(w.one)("intercompany_shared_charge_invoices", {
      source_company_id: w.sourceCompanyId,
      external_invoice_key: `${w.tag}-INV-${confirmed}`,
      charge_type: "freight",
      face_amount: "50.00",
      evidence_reference: "Carrier bill 88",
      created_by: w.userId,
    });
    await w.q("INSERT INTO intercompany_shared_charge_allocations(invoice_id,trade_id,amount) VALUES($1,$2,50)", [
      id,
      tradeId,
    ]);
    if (confirmed)
      await w.q("UPDATE intercompany_shared_charge_invoices SET state='confirmed', confirmed_at=now() WHERE id=$1", [
        id,
      ]);
    return id;
  }

  it("shows the purchasing owner how the invoice was split over the containers", () =>
    inWorld(async (w) => {
      const trade = await w.trade();
      const id = await invoice(w, trade.tradeId);
      const detail = await sharedInvoiceDetail(id, w.identity());
      expect(detail).toMatchObject({
        invoiceId: id,
        chargeType: "freight",
        faceAmount: "50.00",
        evidenceReference: "Carrier bill 88",
        allocations: [{ tradeId: trade.tradeId, amount: "50.00", containerNumber: `${w.tag}A` }],
      });
    }));

  it("is not shown before confirmation, to the buyer without a grant, or by a bad number", () =>
    inWorld(async (w) => {
      const trade = await w.trade();
      const draft = await invoice(w, trade.tradeId, false);
      const confirmed = await invoice(w, trade.tradeId);
      await expect(sharedInvoiceDetail(0, w.identity())).rejects.toMatchObject({
        code: "IC_CHARGE_INPUT",
        status: 422,
      });
      await expect(sharedInvoiceDetail(draft, w.identity())).rejects.toMatchObject({
        code: "IC_CHARGE_NOT_FOUND",
        status: 404,
      });
      await expect(sharedInvoiceDetail(confirmed, w.identity(w.destinationCompanyId))).rejects.toMatchObject({
        code: "IC_CHARGE_FORBIDDEN",
        status: 403,
      });
    }));
});

describe("daybook line of an old container import", () => {
  it("shows one purchase line and hides the sale, cost and later netting vouchers", () =>
    inWorld(async (w) => {
      const trade = await w.trade();
      const { sourcePurchase, sale, cost } = trade.vouchers;
      const netting = 1_999_999_999;
      await trade.audit({ originalSupplierVoucherIds: [sourcePurchase, "not a number"] });
      await rowInserter(w.one)("intercompany_audit_events", {
        event_key: `ic-technical-profit-normalized:${trade.tradeId}`,
        relationship_id: w.relationshipId,
        source_company_id: w.sourceCompanyId,
        event_type: "technical-profit-normalized",
        payload: JSON.stringify({ voucherId: netting }),
      });
      const item = (id: number) => ({
        _type: "voucher",
        data: { id, companyId: w.sourceCompanyId, description: "Posted text" },
      });
      const other = item(1_999_999_998);
      const rows = await withLegacyImportConsolidation(
        [item(sourcePurchase), item(sale), item(cost), item(netting), other],
        w.sourceCompanyId
      );
      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual(other);
      expect(rows[0]).toMatchObject({ data: { id: sourcePurchase } });
      expect(JSON.stringify(rows[0])).toContain(`${w.tag}A - `);
      expect(JSON.stringify(rows[0])).toContain(` - ${w.tag} E Holdings`);
    }));
});

describe("recorded origin of historical stock", () => {
  it("follows merges to the item now in use, and refuses damaged evidence", () =>
    inWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const group = await insert("stock_groups", { company_id: 8, code: `${w.tag}G`, name: "Origin group" });
        const item = (company: number, code: string, name = code) =>
          insert("stock_items", {
            company_id: company,
            code,
            name,
            uom: "Bales",
            stock_group_id: company === 8 ? group : null,
          });
        const [oldItem, kept, latest] = [await item(13, "OLD"), await item(13, "KEPT"), await item(13, "LATEST")];
        const [good, damaged, unrecorded] = [await item(8, "EG101"), await item(8, "EG102"), await item(8, "EG103")];
        const merge = (from: number, to: number) =>
          insert("stock_item_merge_logs", {
            company_id: 13,
            merged_item_id: from,
            merged_item_code: "A",
            merged_item_name: "A",
            kept_item_id: to,
            kept_item_code: "B",
            kept_item_name: "B",
            merged_by_user_id: w.userId,
          });
        await merge(oldItem, kept);
        await merge(kept, latest);
        const proof = (erpItem: number, storedItem: number) =>
          insert("intercompany_audit_events", {
            event_key: `properties-historical-stock:v1:13:8:${erpItem}`,
            source_company_id: 13,
            event_type: "properties-historical-stock-source-identity",
            source_reference: `8:${erpItem}`,
            payload: JSON.stringify({
              version: "properties-historical-stock-source-identity-v1",
              propertiesCompanyId: 13,
              propertiesStockItemId: oldItem,
              erpCompanyId: 8,
              erpStockItemId: storedItem,
              storageCode: "OLD",
              original: { code: "EG101", name: "Shirts", uom: "Bales", aliases: [], groupId: group },
            }),
          });
        await proof(good, good);
        await proof(damaged, good);
        const identity = (id: number, code: string) => ({
          id,
          companyId: 8,
          code,
          name: code,
          uom: "Bales",
          stockGroupId: group,
          active: true,
          deletedAt: null,
        });
        const line = (barcode: string, rowNum: number) => ({
          destinationCompanyId: 8,
          barcode,
          itemName: barcode,
          containerNumber: "C1",
          rowNum,
        });
        const input = {
          lines: [line("eg101", 1), line("EG102", 2), line("EG900", 3)],
          items: [identity(good, "EG101"), identity(damaged, "EG102"), identity(unrecorded, "EG103")],
          aliases: [{ companyId: 8, aliasCode: "eg900", stockItemId: unrecorded }],
        };
        const proofs = await loadKinshasaHistoricalStockProofs(db, group, input);
        expect(proofs.get(good)).toMatchObject({
          propertiesStockItemId: oldItem,
          resolvedPropertiesStockItemId: latest,
        });
        expect(proofs.get(damaged)).toBeNull();
        expect(proofs.has(unrecorded)).toBe(false);
        expect((await loadKinshasaHistoricalStockProofs(db, undefined, input)).size).toBe(0);
        expect((await loadKinshasaHistoricalStockProofs(db, group, { ...input, lines: [] })).size).toBe(0);
      },
      { fixedCompanyIds: { source: 13, destination: 8 } }
    ));
});

describe("purchasing switch rehearsal", () => {
  const request = (w: IntercompanyTradeWorld, role: string) => {
    const otw = {
      baselineDigest: "stale",
      mappings: [],
      postingDate: "2026-06-02",
      reason: "Rehearse the switch",
      containerIds: [],
      confirmations: [],
      fullGroup: true,
    };
    return {
      propertiesCompanyId: w.sourceCompanyId,
      erpCompanyId: w.destinationCompanyId,
      asOf: "2026-06-02",
      userId: w.userId,
      username: "owner",
      role,
      parent: { baselineDigest: "stale", childDecisions: [], legacyCredits: [] },
      otw,
      expectedParentDigest: "stale",
      expectedOtwDigest: "stale",
      expectedOriginalParentDigest: "stale",
      expectedProvisioningDigest: "stale",
      provisioningEvidence: "Reviewed by the owner",
    };
  };

  it("is refused to an owner, and to a developer whose reviewed evidence is out of date", () =>
    inWorld(async (w) => {
      await w.q("UPDATE user_company_roles SET role='Developer' WHERE user_id=$1", [w.userId]);
      const before = await w.q("SELECT count(*)::int AS n FROM vouchers");
      await expect(rehearsePropertiesParentCutover(request(w, "Owner"))).rejects.toThrow("Developer environment");
      await expect(rehearsePropertiesParentCutoverWithProvisioning(request(w, "Owner"))).rejects.toThrow(
        "disposable Developer rehearsals only"
      );
      await expect(rehearsePropertiesParentCutover(request(w, "Developer"))).rejects.toThrow(/evidence|digest|stale/i);
      await expect(rehearsePropertiesParentCutoverWithProvisioning(request(w, "Developer"))).rejects.toMatchObject({
        code: "PROPERTIES_CUTOVER_BASELINE_STALE",
      });
      expect(await w.q("SELECT count(*)::int AS n FROM vouchers")).toEqual(before);
    }));
});
