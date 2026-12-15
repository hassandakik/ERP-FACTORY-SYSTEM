/**
 * ERP container document and freight reads under /api/factory/containers/:id.
 *
 * A user who worked in a Factory company and then switched to an ERP company can
 * still carry the Factory company in the session. These reads must follow the
 * selected ERP company, return only that company's rows, and refuse another
 * company's container. Their registration ahead of the legacy docs handlers is
 * pinned by tests/route-manifest.test.ts.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { registerFactoryContainerReadAccessRoutes } from "../server/routes/factory/factoryContainerReadAccessRoutes";
import type { Response } from "express";
import { captureRouteHandlers } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

async function erpCompanyWithContainer(world: FactoryWorld, code: string) {
  const companyId = await world.one(
    `INSERT INTO companies (code, name, company_type, base_currency)
     VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [code.slice(0, 18)]
  );
  const supplierId = await world.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email)
     VALUES ($1, $2::text, $2::text, 'supplier@example.invalid') RETURNING id`,
    [companyId, `${code}S`]
  );
  const containerId = await world.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id)
     VALUES ($1, $2::text, '2026-01-01', $3) RETURNING id`,
    [companyId, `${code}C`, supplierId]
  );
  return { companyId, containerId };
}

describe("ERP container document and freight reads", () => {
  it("follow the selected ERP company over a stale Factory company and stay company-scoped", async () => {
    await withFactoryWorld(async (world) => {
      const own = await erpCompanyWithContainer(world, `EA${world.tag}`);
      const foreign = await erpCompanyWithContainer(world, `EB${world.tag}`);
      await world.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        world.userId,
        own.companyId,
      ]);

      const docTypeId = await world.one(
        `INSERT INTO container_document_types (code, label, is_required) VALUES ($1::text, $1::text, true) RETURNING id`,
        [`BL${world.tag}`.slice(0, 30)]
      );
      for (const container of [own, foreign]) {
        await world.q(
          `INSERT INTO container_documents (company_id, container_id, doc_type_id, file_name, storage_key)
           VALUES ($1, $2, $3, 'bill.pdf', $4)`,
          [container.companyId, container.containerId, docTypeId, `key-${container.containerId}`]
        );
        await world.q(`INSERT INTO container_freight (company_id, container_id, freight_amount) VALUES ($1, $2, 500)`, [
          container.companyId,
          container.containerId,
        ]);
      }

      // The agent first worked in the Factory company, then switches to the ERP company.
      const switched = await world.agent.post("/api/auth/set-company").send({ companyId: own.companyId });
      expect(switched.status, switched.text).toBe(200);

      const docs = await world.agent.get(`/api/factory/containers/${own.containerId}/documents`);
      expect(docs.status, docs.text).toBe(200);
      expect(docs.body.documents.map((doc: { containerId: number }) => doc.containerId)).toEqual([own.containerId]);
      expect(docs.body.completeness).toMatchObject({ uploaded: 1 });

      const freight = await world.agent.get(`/api/factory/containers/${own.containerId}/freight`);
      expect(freight.status, freight.text).toBe(200);
      expect(freight.body).toHaveLength(1);
      expect(freight.body[0]).toMatchObject({ containerId: own.containerId, computedStatus: "UNPAID" });

      for (const path of ["documents", "freight"]) {
        const denied = await world.agent.get(`/api/factory/containers/${foreign.containerId}/${path}`);
        expect(denied.status, path).toBe(403);
      }
    });
  });

  it("prefer the session's current ERP company even when a stale Factory company is still pinned", async () => {
    await withFactoryWorld(async (world) => {
      const own = await erpCompanyWithContainer(world, `EC${world.tag}`);
      // Call the route handlers directly (after requireAuth), so the session can
      // carry a Factory company the HTTP middleware would otherwise normalise.
      const handlers = captureRouteHandlers(registerFactoryContainerReadAccessRoutes);

      for (const path of ["documents", "freight"]) {
        let status = 200;
        const double: Pick<Response, "status" | "json"> = {
          status(code: number) {
            status = code;
            return res;
          },
          json: () => res,
        };
        const res = double as Response;
        await defined(
          handlers.get(`GET /api/factory/containers/:containerId/${path}`),
          "GET /api/factory/containers/:containerId/${path} handler"
        )(
          {
            params: { containerId: String(own.containerId) },
            session: { currentCompanyId: own.companyId, factoryCompanyId: world.companyId },
          },
          res
        );
        expect(status, path).toBe(200);
      }
    });
  });
});
