/**
 * A physical container traded Properties -> ERP stays owned by the Properties
 * company but appears in the destination ERP company's container lists, named
 * after its parent, through both list families (the plain list and the paged
 * lists), and only while the trade is active. Over HTTP on the intercompany
 * trade fixture in a rolled-back transaction.
 */
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { cancelUnreceivedTrade } from "../server/services/intercompany/cancel";

const PASSWORD = "linked-container-list-pass";
let loginSeq = 0;

async function signIn(w: IntercompanyTradeWorld, companyId: number) {
  await w.q(`UPDATE users SET password = $1 WHERE id = $2`, [await bcrypt.hash(PASSWORD, 4), w.userId]);
  const [{ username }] = await w.q<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [w.userId]);
  const agent = request.agent(await rolledBackApp());
  loginSeq += 1;
  const login = await agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `10.66.${(loginSeq >> 8) & 255}.${loginSeq & 255}`)
    .send({ username, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed ${login.status}`);
  const set = await agent.post("/api/auth/set-company").send({ companyId });
  if (set.status !== 200) throw new Error(`set-company failed ${set.status}`);
  return agent;
}

type Row = { id: number; companyId: number; linkedParentCompanyName?: string | null };
const rowsOf = (body: unknown): Row[] =>
  Array.isArray(body) ? body : ((body as { data?: Row[]; items?: Row[] }).data ?? (body as { items: Row[] }).items);

const LISTS = ["/api/containers", "/api/containers?page=1&limit=200", "/api/containers/active"];

describe("linked containers in the destination company's lists", () => {
  it("lists the parent's physical container, named after the parent, in every list family", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const t = await w.trade("A");
      const agent = await signIn(w, w.destinationCompanyId);
      for (const path of LISTS) {
        const res = await agent.get(path);
        expect(res.status, `${path}: ${res.text}`).toBe(200);
        const row = rowsOf(res.body).find((container) => container.id === t.containerId);
        expect(row, path).toBeDefined();
        expect(row?.companyId, path).toBe(w.sourceCompanyId);
        expect(row?.linkedParentCompanyName, path).toBe(w.sourceName);
      }
    }));

  it("hides it again once the trade is cancelled, and never shows it to an unrelated company", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const cancelled = await w.trade("C");
      await cancelled.audit();
      await cancelUnreceivedTrade(
        {
          tradeId: cancelled.tradeId,
          expectedVersion: 1,
          requestKey: `list-cancel-${w.tag}`,
          postingDate: "2026-06-25",
          reason: "Sale called off",
          cancellationEvidence: "Buyer letter",
          sharedChargeDecision: "none",
          confirmGoodsNotReceived: true,
          confirmNoRealCashReversal: true,
        },
        w.identity()
      );
      const active = await w.trade("A");
      const agent = await signIn(w, w.destinationCompanyId);
      for (const path of LISTS) {
        const ids = rowsOf((await agent.get(path)).body).map((container) => container.id);
        expect(ids, path).not.toContain(cancelled.containerId);
        expect(ids, path).toContain(active.containerId);
      }

      const outsider = await w.company("OUT", "erp");
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')`, [
        w.userId,
        outsider,
      ]);
      const unrelated = await signIn(w, outsider);
      for (const path of LISTS) {
        const ids = rowsOf((await unrelated.get(path)).body).map((container) => container.id);
        expect(ids, path).not.toContain(active.containerId);
      }
    }));
});


describe("linked container document and freight reads", () => {
  it("allows the active destination to read its own data without exposing the physical owner's records", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const active = await w.trade("DOC");
      const cancelled = await w.trade("CANCEL");
      await cancelled.audit();
      await cancelUnreceivedTrade(
        {
          tradeId: cancelled.tradeId,
          expectedVersion: 1,
          requestKey: `docs-cancel-${w.tag}`,
          postingDate: "2026-06-25",
          reason: "Sale called off",
          cancellationEvidence: "Buyer letter",
          sharedChargeDecision: "none",
          confirmGoodsNotReceived: true,
          confirmNoRealCashReversal: true,
        },
        w.identity()
      );

      const docTypeId = await w.one(
        "INSERT INTO container_document_types (code, label, is_required) VALUES ($1::text, $1::text, true) RETURNING id",
        [`BL${w.tag}`]
      );
      await w.q(
        "INSERT INTO container_documents (company_id, container_id, doc_type_id, file_name, storage_key) VALUES ($1, $2, $3, 'private-source.pdf', 'private-source-key')",
        [w.sourceCompanyId, active.containerId, docTypeId]
      );
      await w.q(
        "INSERT INTO container_freight (company_id, container_id, freight_amount) VALUES ($1, $2, 500)",
        [w.sourceCompanyId, active.containerId]
      );

      const paths = (containerId: number) => ({
        documents: `/api/factory/containers/${containerId}/documents`,
        freight: `/api/factory/containers/${containerId}/freight`,
      });
      const activePaths = paths(active.containerId);
      const destination = await signIn(w, w.destinationCompanyId);
      const docs = await destination.get(activePaths.documents);
      expect(docs.status, docs.text).toBe(200);
      expect(docs.body.documents).toEqual([]);
      const freight = await destination.get(activePaths.freight);
      expect(freight.status, freight.text).toBe(200);
      expect(freight.body).toEqual([]);

      for (const path of Object.values(paths(cancelled.containerId))) {
        const denied = await destination.get(path);
        expect(denied.status, denied.text).toBe(403);
      }

      const source = await signIn(w, w.sourceCompanyId);
      const sourceDocs = await source.get(activePaths.documents);
      expect(sourceDocs.status, sourceDocs.text).toBe(200);
      expect(sourceDocs.body.documents).toEqual([expect.objectContaining({ fileName: "private-source.pdf" })]);
      const sourceFreight = await source.get(activePaths.freight);
      expect(sourceFreight.status, sourceFreight.text).toBe(200);
      expect(sourceFreight.body).toEqual([expect.objectContaining({ containerId: active.containerId, computedStatus: "UNPAID" })]);

      const outsider = await w.company("OUT", "erp");
      await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')", [
        w.userId,
        outsider,
      ]);
      const unrelated = await signIn(w, outsider);
      for (const path of Object.values(activePaths)) {
        const denied = await unrelated.get(path);
        expect(denied.status, denied.text).toBe(403);
      }
    }));
});

describe("linked containers in Agent/Duty", () => {
  it("shows the OTW container in its destination, once across all accessible companies, and never as a posted duty", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const t = await w.trade("A");
      await w.q(
        "UPDATE containers SET agent = 'Tracking fixture agent', duty_fee = 8150, number_plate = 'T791FIX' WHERE id = $1",
        [t.containerId]
      );
      const agent = await signIn(w, w.destinationCompanyId);
      const url = "/api/git/agent-duty-summary";
      const destination = await agent.get(url);
      expect(destination.status, destination.text).toBe(200);
      expect(destination.body.agents).toContainEqual(
        expect.objectContaining({
          agentName: "Tracking fixture agent",
          offloadedDutyTotal: 0,
          activePreviewRows: [
            expect.objectContaining({ id: t.containerId, companyId: w.sourceCompanyId, trackingOnly: true }),
          ],
        })
      );
      const all = await agent.get(url).query({ allCompanies: "true" });
      expect(all.status, all.text).toBe(200);
      const views = all.body.companies.filter((section: typeof destination.body) =>
        section.agents.some((row: { activePreviewRows: Row[] }) =>
          row.activePreviewRows.some((c) => c.id === t.containerId)
        )
      );
      expect(views.map((section: typeof destination.body) => section.companyId)).toEqual([w.destinationCompanyId]);

      const outsider = await w.company("OUT", "erp");
      await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')", [
        w.userId,
        outsider,
      ]);
      const unrelated = await signIn(w, outsider);
      const other = await unrelated.get(url);
      expect(other.status, other.text).toBe(200);
      expect(other.body.agents).toEqual([]);
      const locationId = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Tracking fixture yard') RETURNING id",
        [w.destinationCompanyId, w.tag + "Y"]
      );
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "tracking-receipt-" + w.tag,
          postingDate: "2026-06-20",
          locationId,
          inventoryAccountId,
          arrivalEvidence: "Signed gate pass",
          reason: "Fixture received",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        w.identity(w.destinationCompanyId)
      );

      const afterReceipt = await agent.get(url);
      expect(afterReceipt.status, afterReceipt.text).toBe(200);
      expect(afterReceipt.body.agents).toEqual([]);
      const truckListing = await agent.get("/api/git/containers").query({ all: "true" });
      expect(truckListing.status, truckListing.text).toBe(200);
      expect(truckListing.body.containers.map((c: Row) => c.id)).not.toContain(t.containerId);
    }));
});

describe("Analytics Container Report destination", () => {
  it("shows each trading import once under its destination and uses the linked offload date", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const t = await w.trade("REPORT");
      const agent = await signIn(w, w.destinationCompanyId);
      const reportPath = "/api/reports/containers";
      const range = { startDate: "2026-06-01", endDate: "2026-06-30" };
      const before = await agent.get(reportPath).query({ ...range, status: "OTW" });
      expect(before.status, before.text).toBe(200);
      expect(before.body.containers).toEqual([
        expect.objectContaining({
          id: t.containerId,
          companyId: w.destinationCompanyId,
          status: "OTW",
          supplierId: w.externalSupplierId,
          supplierName: "External Mill",
          grandTotal: "100.00",
        }),
      ]);
      const all = await agent.get(reportPath).query({ ...range, status: "OTW", allCompanies: "true" });
      expect(all.status, all.text).toBe(200);
      expect(all.body.containers.filter((r: Row) => r.id === t.containerId)).toHaveLength(1);
      const filtered = await agent.get(reportPath).query({ ...range, status: "OTW", supplierId: w.externalSupplierId });
      expect(filtered.status, filtered.text).toBe(200);
      expect(filtered.body.containers.map((r: Row) => r.id)).toEqual([t.containerId]);
      const internal = await agent.get(reportPath).query({ ...range, status: "OTW", supplierId: w.partnerSupplierId });
      expect(internal.status, internal.text).toBe(200);
      expect(internal.body.containers).toEqual([]);

      const locationId = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Report yard') RETURNING id",
        [w.destinationCompanyId, w.tag + "Y"]
      );
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "report-receipt-" + w.tag,
          postingDate: "2026-06-20",
          locationId,
          inventoryAccountId,
          arrivalEvidence: "Signed gate pass",
          reason: "Fixture received",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        w.identity(w.destinationCompanyId)
      );
      const dated = await agent
        .get(reportPath)
        .query({ status: "Offloaded", startDate: "2026-06-20", endDate: "2026-06-20" });
      expect(dated.status, dated.text).toBe(200);
      expect(dated.body.containers).toEqual([
        expect.objectContaining({
          id: t.containerId,
          companyId: w.destinationCompanyId,
          status: "OFFLOADED",
          supplierId: w.externalSupplierId,
          supplierName: "External Mill",
          offloadDate: "2026-06-20",
          grandTotal: "100.00",
          totalContainerCost: "100.00",
        }),
      ]);
      const otwAfter = await agent.get(reportPath).query({ ...range, status: "OTW", allCompanies: "true" });
      expect(otwAfter.status, otwAfter.text).toBe(200);
      expect(otwAfter.body.containers.map((r: Row) => r.id)).not.toContain(t.containerId);
      const outsider = await w.company("OUT", "erp");
      await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')", [
        w.userId,
        outsider,
      ]);
      const unrelated = await signIn(w, outsider);
      const other = await unrelated.get(reportPath).query({ ...range, status: "Offloaded" });
      expect(other.status, other.text).toBe(200);
      expect(other.body.containers).toEqual([]);
    }));
});
