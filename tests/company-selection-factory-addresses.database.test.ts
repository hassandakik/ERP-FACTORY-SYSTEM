/**
 * Factory addresses keep using the Factory company while another tab has an ERP company
 * open, except the ERP container documents and freight that live under /api/factory.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { openErpCompany } from "./helpers/openErpCompany";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const product = (w: FactoryWorld, company_id: number, name: string) =>
  rowInserter(w.one)("factory_bale_products", { company_id, code: name, article_code: name, name });

const products = (w: FactoryWorld, ids: number[]) =>
  w.q<{ name: string; active: boolean }>(
    `SELECT name, active FROM factory_bale_products WHERE id = ANY($1) ORDER BY id`,
    [ids]
  );

describe("Factory addresses with an ERP company open in another tab", () => {
  it("switch off and delete only the Factory company's products", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const ours = await product(w, w.companyId, "Factory coats");
      const theirs = await product(w, erpId, "ERP coats");
      const toggle = { ids: [ours, theirs], active: false };

      await w.agent.post("/api/factory/bale-products/bulk-toggle-active").send(toggle);
      expect((await products(w, [theirs]))[0]).toEqual({ name: "ERP coats", active: true });

      expect((await w.agent.delete(`/api/factory/bale-products/${theirs}`).send()).status).toBe(404);
      await ok(w, "delete", `/api/factory/bale-products/${ours}`);
      expect((await products(w, [ours, theirs])).map((row) => row.active)).toEqual([false, true]);
    }));

  it("list and rename the Factory company's label colours", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const colour = (company_id: number) =>
        rowInserter(w.one)("factory_label_design_colors", {
          company_id,
          slug: "teal",
          label: `Teal ${company_id}`,
          color_hex: "#008080",
        });
      await colour(w.companyId);
      await colour(erpId);

      const list = await ok(w, "get", "/api/factory/label-design-colors");
      expect(list).toContainEqual(expect.objectContaining({ slug: "teal", label: `Teal ${w.companyId}` }));
      await ok(w, "patch", "/api/factory/label-design-colors/teal", { label: "Sea" });
      const rows = await w.q<{ label: string }>(
        `SELECT label FROM factory_label_design_colors WHERE company_id = ANY($1) AND slug = 'teal' ORDER BY company_id`,
        [[w.companyId, erpId]]
      );
      expect(rows.map((row) => row.label)).toEqual(["Sea", `Teal ${erpId}`]);
    }));

  it("show ERP container documents and freight of the ERP company only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const insert = rowInserter(w.one);
      const container = async (company_id: number) =>
        insert("containers", {
          company_id,
          container_number: `${w.tag.slice(-6)}${company_id}`,
          supplier_id: await insert("suppliers", {
            company_id,
            code: `${w.tag}${company_id}`,
            legal_name: "Mill",
            email: "mill@example.com",
          }),
          import_date: "2026-01-05",
        });
      const ours = await container(erpId);
      const theirs = await container(w.companyId);
      for (const page of ["documents", "freight"]) {
        await ok(w, "get", `/api/factory/containers/${ours}/${page}`);
        expect((await w.agent.get(`/api/factory/containers/${theirs}/${page}`)).status).toBe(403);
      }
    }));
});
