/**
 * Write routes that every signed-in role used to reach (security audit
 * SEC-03) now carry a role guard like their neighbours:
 *
 * - company-wide settings and agent ledger notes/adjustments/prepaid:
 *   Admin/Owner (Developer always admitted);
 * - dismissing and resolving business alerts: Admin/Owner/Manager, as the
 *   alert list (reopening stays Admin/Developer);
 * - payroll, HR groups, insurance members, account pins, bale/production
 *   stock, stock line edits and supplier profit-check saves: every role
 *   except POS (requireNonPOS);
 * - supplier proforma lines, container loaded items, stock transfer lines and
 *   code aliases: the module permission of their neighbours.
 *
 * Each refusal happens before validation or the handler runs, so an empty
 * body is enough; the allowed role is shown to get past the guard.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

type Method = "post" | "put" | "patch" | "delete";
type Route = [Method, string];

const ADMIN_OWNER_ROUTES = (companyId: number): Route[] => [
  ["post", "/api/company-settings"],
  ["put", `/api/git/agent-note/${companyId}/agent-a`],
  ["post", `/api/git/agent-adjustments/${companyId}/agent-a`],
  ["delete", `/api/git/agent-adjustments/${companyId}/agent-a/999999`],
  ["post", `/api/git/agent-prepaid/${companyId}/agent-a/set-all`],
  ["post", `/api/git/agent-prepaid/${companyId}/agent-a/replace`],
];

const MANAGER_ROUTES: Route[] = [
  ["post", "/api/business-alerts/999999/dismiss"],
  ["post", "/api/business-alerts/999999/resolve"],
];

const NON_POS_ROUTES: Route[] = [
  ["post", "/api/payroll/workers/999999/deductions"],
  ["delete", "/api/payroll/workers/999999/deductions/999999"],
  ["post", "/api/insurance/members"],
  ["patch", "/api/insurance/members/999999"],
  ["patch", "/api/insurance/members/999999/toggle"],
  ["delete", "/api/insurance/members/999999"],
  ["post", "/api/insurance/generate"],
  ["post", "/api/employee-groups"],
  ["patch", "/api/employee-groups/999999"],
  ["delete", "/api/employee-groups/999999"],
  ["post", "/api/employee-groups/999999/members/999999"],
  ["delete", "/api/employee-groups/999999/members/999999"],
  ["post", "/api/worker-groups"],
  ["delete", "/api/worker-groups/999999"],
  ["post", "/api/worker-groups/999999/members/999999"],
  ["delete", "/api/worker-groups/999999/members/999999"],
  ["post", "/api/agent-accounts"],
  ["delete", "/api/agent-accounts/999999"],
  ["post", "/api/freight-accounts"],
  ["delete", "/api/freight-accounts/999999"],
  ["post", "/api/snapshot-pinned-accounts/agent"],
  ["delete", "/api/snapshot-pinned-accounts/agent/999999"],
  ["post", "/api/dashboard-cash-accounts"],
  ["delete", "/api/dashboard-cash-accounts/999999"],
  ["patch", "/api/dashboard-cash-accounts/reorder"],
  ["post", "/api/dashboard-payable-accounts"],
  ["delete", "/api/dashboard-payable-accounts/999999"],
  ["patch", "/api/dashboard-payable-accounts/reorder"],
  ["put", "/api/dashboard-account-selections/cash"],
  ["post", "/api/supplier-profit-check/save-proforma"],
  ["put", "/api/supplier-profit-check/proforma/999999/update-items"],
  ["post", "/api/supplier-profit-check/add-stock-item"],
  ["delete", "/api/stock-item-code-aliases/999999"],
  ["patch", "/api/stock-transfer-items/999999"],
  ["patch", "/api/stock-adjustment-items/999999"],
  ["post", "/api/bale-product-categories"],
  ["patch", "/api/bale-product-categories/999999"],
  ["delete", "/api/bale-product-categories/999999"],
  ["post", "/api/bale-products"],
  ["patch", "/api/bale-products/999999"],
  ["delete", "/api/bale-products/999999"],
  ["post", "/api/bale-label-prints/allocate-pool"],
  ["post", "/api/bale-label-prints"],
  ["post", "/api/bale-label-prints/reprint"],
  ["post", "/api/production-raw-stock/offload"],
  ["post", "/api/mix-batches"],
  ["post", "/api/mix-batches/999999/sources"],
  ["post", "/api/production-bales/create-batch"],
  ["post", "/api/production-bales/finalize"],
  ["post", "/api/production-bales"],
  ["post", "/api/production-bales/bulk"],
  ["post", "/api/production-bales/scan"],
  ["delete", "/api/production-bales/999999"],
  ["patch", "/api/production-bales/999999/status"],
  ["patch", "/api/production-bales/bulk-status"],
  ["post", "/api/bale-transfers"],
  ["patch", "/api/bale-transfers/999999/complete"],
  ["delete", "/api/bale-transfers/999999"],
  ["patch", "/api/bale-transfers/999999"],
  ["post", "/api/file-folders"],
  ["patch", "/api/file-folders/999999"],
  ["delete", "/api/file-folders/999999"],
  ["post", "/api/files/upload"],
  ["patch", "/api/files/999999"],
  ["delete", "/api/files/999999"],
  ["post", "/api/supplier-profit-check/analyze"],
];

/** Checks that used to sit inside the handler and are now declared guards. */
const PRIVILEGED_ROUTES: Route[] = [
  ["post", "/api/business-alerts/run-checks"],
  ["post", "/api/whatsapp/message-schedules"],
  ["put", "/api/whatsapp/message-schedules/999999"],
  ["delete", "/api/whatsapp/message-schedules/999999"],
  ["post", "/api/container-tracking/bulk-settings"],
  ["patch", "/api/container-tracking/999999/settings"],
];

const ADMIN_ROUTES: Route[] = [
  ["post", "/api/business-alerts/999999/reopen"],
  ["post", "/api/approvals/999999/approve"],
  ["post", "/api/approvals/999999/reject"],
  ["post", "/api/approvals/999999/execute"],
  ["put", "/api/notification-rules"],
];

const DEVELOPER_ROUTES: Route[] = [
  ["patch", "/api/screen-feed/admin/runtime"],
  ["post", "/api/screen-feed/admin/runtime/reset-metrics"],
  ["patch", "/api/screen-feed/admin/rollout"],
  ["post", "/api/screen-feed/admin/rollout/rollback"],
];

const MODULE_PERMISSION_ROUTES: Route[] = [
  ["patch", "/api/supplier-proforma-lines/999999"],
  ["delete", "/api/supplier-proforma-lines/999999"],
  ["patch", "/api/container-loaded-items/999999"],
  ["delete", "/api/container-loaded-items/999999"],
  ["delete", "/api/stock-item-code-aliases/999999"],
  ["patch", "/api/stock-transfer-items/999999"],
];

type Agent = Awaited<ReturnType<Parameters<Parameters<typeof withFactoryWorld>[0]>[0]["agentFor"]>>;

async function statuses(agent: Agent, routes: Route[]) {
  const result: string[] = [];
  for (const [method, path] of routes) {
    const res = await agent[method](path).send({});
    result.push(`${method.toUpperCase()} ${path} ${res.status}`);
  }
  return result;
}

const expectAll = (routes: Route[], status: number) =>
  routes.map(([method, path]) => `${method.toUpperCase()} ${path} ${status}`);

describe("write-route role guards", () => {
  it("refuses company settings and agent ledger edits to a Manager", async () => {
    await withFactoryWorld(async (w) => {
      const routes = ADMIN_OWNER_ROUTES(w.companyId);
      const manager = await w.agentFor("Manager");
      expect(await statuses(manager, routes)).toEqual(expectAll(routes, 403));
    });
  });

  it("lets an Owner save company settings", async () => {
    await withFactoryWorld(async (w) => {
      const owner = await w.agentFor("Owner");
      const res = await owner.post("/api/company-settings").send({ timezone: "Africa/Accra" });
      expect(res.status).toBe(200);
      expect(res.body.timezone).toBe("Africa/Accra");
    });
  });

  it("refuses business-alert actions to a Normal User and lets a Manager through", async () => {
    await withFactoryWorld(async (w) => {
      const normal = await w.agentFor("Normal User");
      expect(await statuses(normal, MANAGER_ROUTES)).toEqual(expectAll(MANAGER_ROUTES, 403));
      const manager = await w.agentFor("Manager");
      for (const status of await statuses(manager, MANAGER_ROUTES)) expect(status).not.toMatch(/ 403$/);
    });
  });

  it("refuses payroll, HR, account pins and stock writes to a POS user", async () => {
    await withFactoryWorld(async (w) => {
      const pos = await w.agentFor("POS");
      expect(await statuses(pos, NON_POS_ROUTES)).toEqual(expectAll(NON_POS_ROUTES, 403));
    });
  });

  it("still lets a Manager create a file folder", async () => {
    await withFactoryWorld(async (w) => {
      const manager = await w.agentFor("Manager");
      const res = await manager.post("/api/file-folders").send({ name: `${w.tag} folder` });
      expect(res.status).toBeLessThan(300);
    });
  });

  it("requires the neighbouring module permission for proforma, loaded-item and stock line edits", async () => {
    await withFactoryWorld(async (w) => {
      const normal = await w.agentFor("Normal User");
      expect(await statuses(normal, MODULE_PERMISSION_ROUTES)).toEqual(expectAll(MODULE_PERMISSION_ROUTES, 403));
    });
  });

  it("keeps a shared file safe from a POS user and lets a Manager rename and delete it", async () => {
    await withFactoryWorld(async (w) => {
      const fileId = await w.one(
        `INSERT INTO stored_files (company_id, file_name, file_type, file_size, file_data)
         VALUES ($1, 'rates.txt', 'text/plain', 3, 'YWJj') RETURNING id`,
        [w.companyId]
      );
      const pos = await w.agentFor("POS");
      expect((await pos.delete(`/api/files/${fileId}`).send({})).status).toBe(403);
      expect(await w.q("SELECT id FROM stored_files WHERE id = $1", [fileId])).toHaveLength(1);

      const manager = await w.agentFor("Manager");
      expect((await manager.patch(`/api/files/${fileId}`).send({ displayName: "Rates" })).status).toBe(200);
      expect((await manager.delete(`/api/files/${fileId}`).send({})).status).toBe(200);
      expect(await w.q("SELECT id FROM stored_files WHERE id = $1", [fileId])).toHaveLength(0);
    });
  });

  it("admits exactly the roles each formerly handler-checked route allowed", async () => {
    await withFactoryWorld(async (w) => {
      const expectAdmitted = async (role: string, routes: Route[]) => {
        for (const status of await statuses(await w.agentFor(role), routes)) expect(status).not.toMatch(/ 403$/);
      };
      expect(await statuses(await w.agentFor("Manager"), PRIVILEGED_ROUTES)).toEqual(expectAll(PRIVILEGED_ROUTES, 403));
      await expectAdmitted("Owner", PRIVILEGED_ROUTES);
      expect(await statuses(await w.agentFor("Owner"), ADMIN_ROUTES)).toEqual(expectAll(ADMIN_ROUTES, 403));
      await expectAdmitted("Admin", ADMIN_ROUTES);
      expect(await statuses(await w.agentFor("Admin"), DEVELOPER_ROUTES)).toEqual(expectAll(DEVELOPER_ROUTES, 403));
      await expectAdmitted("Developer", DEVELOPER_ROUTES);
    });
  });

  it("does not let a Supplier Partner POS user post prepaid charges or change item aliases", async () => {
    await withFactoryWorld(
      async (w) => {
        const routes: Route[] = [
          ["post", "/api/sp/prepaid"],
          ["post", "/api/sp/aliases"],
          ["delete", "/api/sp/aliases/999999"],
        ];
        expect(await statuses(await w.agentFor("POS"), routes)).toEqual(expectAll(routes, 403));
        const pos = await w.agentFor("POS");
        expect((await pos.get("/api/sp/aliases")).status).toBe(200);
        for (const status of await statuses(await w.agentFor("Manager"), routes)) expect(status).not.toMatch(/ 403$/);
      },
      { companyType: "supplier_partner" }
    );
  });
});
