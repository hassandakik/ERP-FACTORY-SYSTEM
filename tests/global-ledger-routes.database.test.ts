/**
 * Global Ledger HTTP routes against the real app and Postgres, inside one
 * rolled-back transaction per world (withFactoryWorld). The fixture company is
 * switched to an ERP workspace, more companies are added for the same user,
 * and refusals come from real roles, hidden report fields, feature permission
 * rows, company types and stored settings rows: never from mocks.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";

import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { changeSharedGlobalLedgerPin } from "../server/services/globalLedgerPins";

const PIN = "global-ledger-pin-v1:";
const GROUP = "global-ledger-group-v1:";
const MISSING_GROUP = "7e6b22d4-b395-4aef-9294-56f5cc0fcb69";
const DENIED = "Global Ledger is not available for this company or your permissions.";

async function addLedger(w: FactoryWorld, companyId: number, suffix: string) {
  return w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, 'asset') RETURNING id`,
    [companyId, `${w.tag}${suffix}`, `Ledger ${suffix}`]
  );
}

/** Makes the fixture company an ERP workspace with one ledger account. */
async function erpWorld(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp', name = $2 WHERE id = $1`, [w.companyId, `${w.tag} Alpha`]);
  const ledger = await addLedger(w, w.companyId, "LA");
  return { ledger, key: `${w.companyId}:ledger:${ledger}` };
}

/** Another company of `type` where the signed-in Admin holds `role`. */
async function memberCompany(w: FactoryWorld, suffix: string, role: string | null, type = "erp", active = true) {
  const id = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency, active)
     VALUES ($1::varchar, $2::text, $3, 'USD', $4) RETURNING id`,
    [`${w.tag}${suffix}`, `${w.tag} ${suffix}`, type, active]
  );
  if (role) {
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)`, [w.userId, id, role]);
  }
  return id;
}

async function setting(w: FactoryWorld, key: string, value: string) {
  await w.q(`INSERT INTO system_settings (key, value) VALUES ($1, $2)`, [key, value]);
}

async function pins(w: FactoryWorld) {
  const res = await w.agent.get("/api/global-ledger/pins");
  expect(res.status).toBe(200);
  return res.body as { pins: { accountKey: string; groupId: string | null }[]; groups: { id: string; name: string }[] };
}

describe("Global Ledger companies and shared pins", () => {
  it("lists only active ERP, Properties and Supplier Partner companies the user may read", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const beta = await memberCompany(w, "B", "Admin", "properties");
      const viewer = await memberCompany(w, "V", "View Only", "supplier_partner");
      await memberCompany(w, "F", "Admin", "factory");
      await memberCompany(w, "I", "Admin", "erp", false);
      await memberCompany(w, "P", "POS");

      const res = await w.agent.get("/api/global-ledger/companies");
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.body.userId).toBe(w.userId);
      expect(res.body.canManage).toBe(true);
      expect(res.body.companies).toEqual([
        { id: w.companyId, name: `${w.tag} Alpha`, canManage: true },
        { id: beta, name: `${w.tag} B`, canManage: true },
        { id: viewer, name: `${w.tag} V`, canManage: false },
      ]);
    }));

  it("lists exactly the companies and pins whose own accounts the user may open", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const ids = [w.companyId];
      for (const [suffix, role, type, active] of [
        ["A", "Admin", "erp", true],
        ["M", "Manager", "erp", true],
        ["R", "Manager", "supplier_partner", true],
        ["V", "View Only", "properties", true],
        ["P", "POS", "erp", true],
        ["F", "Admin", "factory", true],
        ["I", "Admin", "erp", false],
        ["N", null, "erp", true],
      ] as const) {
        ids.push(await memberCompany(w, suffix, role, type, active));
      }
      const [refusedByFeature, atOneLocation] = [ids[3], await memberCompany(w, "L", "Manager")];
      ids.push(atOneLocation);
      await w.q(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
         VALUES ($1, 'Manager', 'fld_account_balances', false)`,
        [refusedByFeature]
      );
      const place = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
        atOneLocation,
        `${w.tag}X`,
      ]);
      await w.q(`UPDATE user_company_roles SET assigned_location_id = $1 WHERE company_id = $2`, [
        place,
        atOneLocation,
      ]);
      for (const id of ids) await setting(w, `${PIN}${id}:ledger:${await addLedger(w, id, `K${id}`)}`, "1");

      const compare = async () => {
        const open: number[] = [];
        for (const id of ids) {
          const { status } = await w.agent.get(`/api/global-ledger/${id}/accounts`);
          expect([200, 403]).toContain(status);
          if (status === 200) open.push(id);
        }
        const listed = await w.agent.get("/api/global-ledger/companies");
        const listedIds = listed.body.companies.map((company: { id: number }) => company.id);
        expect(listedIds.sort((a: number, b: number) => a - b)).toEqual(open.sort((a, b) => a - b));
        const pinned = (await pins(w)).pins.map((pin) => Number(pin.accountKey.split(":")[0]));
        expect(pinned.sort((a, b) => a - b)).toEqual(open);
        return open;
      };
      const open = await compare();
      expect(open).toContain(w.companyId);
      expect(open).toContain(ids[1]);
      for (const refused of [refusedByFeature, atOneLocation, ids[5], ids[6], ids[7], ids[8]]) {
        expect(open).not.toContain(refused);
      }
      // A hidden balance field closes every company where the user is no administrator.
      await w.q(`UPDATE users SET hidden_erp_cost_fields = ARRAY['accounts_balances'] WHERE id = $1`, [w.userId]);
      expect(await compare()).toEqual([w.companyId, ids[1]]);
    }));

  it("pins, groups, moves, renames, removes groups and unpins accounts", () =>
    withFactoryWorld(async (w) => {
      const { key } = await erpWorld(w);

      const pinned = await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: true });
      expect(pinned.status).toBe(200);
      expect(pinned.body).toEqual({ accountKey: key, pinned: true, success: true });

      expect((await w.agent.put("/api/global-ledger/groups").send({ action: "create", name: " Agents " })).status).toBe(
        200
      );
      const { groups } = await pins(w);
      expect(groups).toEqual([{ id: expect.any(String), name: "Agents" }]);
      const groupId = groups[0].id;

      expect((await w.agent.patch("/api/global-ledger/pins").send({ accountKey: key, groupId })).status).toBe(200);
      expect((await pins(w)).pins).toEqual([{ accountKey: key, groupId }]);

      // A retried pin keeps its existing group assignment.
      const again = await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: true, groupId: null });
      expect(again.status).toBe(200);
      expect((await pins(w)).pins).toEqual([{ accountKey: key, groupId }]);

      const renamed = await w.agent
        .put("/api/global-ledger/groups")
        .send({ action: "rename", groupId, name: "Agents 2" });
      expect(renamed.status).toBe(200);
      expect((await pins(w)).groups).toEqual([{ id: groupId, name: "Agents 2" }]);

      // Removing a group keeps its pins, ungrouped.
      expect((await w.agent.put("/api/global-ledger/groups").send({ action: "remove", groupId })).status).toBe(200);
      expect(await pins(w)).toEqual({ pins: [{ accountKey: key, groupId: null }], groups: [] });
      const [row] = await w.q(`SELECT value FROM system_settings WHERE key = $1`, [PIN + key]);
      expect(row.value).toBe("1");

      // Pin straight into a group, move it back out, then unpin.
      await w.agent.put("/api/global-ledger/groups").send({ action: "create", name: "Banks" });
      const banks = (await pins(w)).groups[0].id;
      await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: false });
      const grouped = await w.agent
        .put("/api/global-ledger/pins")
        .send({ accountKey: key, pinned: true, groupId: banks });
      expect(grouped.status).toBe(200);
      expect((await pins(w)).pins).toEqual([{ accountKey: key, groupId: banks }]);
      expect((await w.agent.patch("/api/global-ledger/pins").send({ accountKey: key, groupId: null })).status).toBe(
        200
      );
      expect((await pins(w)).pins).toEqual([{ accountKey: key, groupId: null }]);

      const unpinned = await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: false });
      expect(unpinned.body).toEqual({ accountKey: key, pinned: false, success: true });
      expect((await pins(w)).pins).toEqual([]);
    }));

  it("answers 404 for missing accounts, pins and groups", () =>
    withFactoryWorld(async (w) => {
      const { key } = await erpWorld(w);
      const absent = `${w.companyId}:ledger:2147483647`;

      const account = await w.agent.put("/api/global-ledger/pins").send({ accountKey: absent, pinned: true });
      expect(account.status).toBe(404);
      expect(account.body.message).toBe("Account is not available in this company.");

      const group = await w.agent
        .put("/api/global-ledger/pins")
        .send({ accountKey: key, pinned: true, groupId: MISSING_GROUP });
      expect(group.status).toBe(404);
      expect(group.body.message).toBe("This group no longer exists.");

      const notPinned = await w.agent.patch("/api/global-ledger/pins").send({ accountKey: key, groupId: null });
      expect(notPinned.status).toBe(404);
      expect(notPinned.body.message).toBe("This account is no longer on the Global Ledger.");

      await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: true });
      const moveMissing = await w.agent
        .patch("/api/global-ledger/pins")
        .send({ accountKey: key, groupId: MISSING_GROUP });
      expect(moveMissing.status).toBe(404);
      expect(moveMissing.body.message).toBe("This group no longer exists.");

      for (const body of [
        { action: "rename", groupId: MISSING_GROUP, name: "Gone" },
        { action: "remove", groupId: MISSING_GROUP },
      ]) {
        const res = await w.agent.put("/api/global-ledger/groups").send(body);
        expect(res.status).toBe(404);
        expect(res.body.message).toBe("This group no longer exists.");
      }
    }));

  it("rejects malformed account keys, group ids and extra fields", () =>
    withFactoryWorld(async (w) => {
      const { key } = await erpWorld(w);
      const bad = [
        ["put", "/api/global-ledger/pins", { accountKey: `${w.companyId}:fixed-asset:1`, pinned: true }],
        ["put", "/api/global-ledger/pins", { accountKey: key, pinned: "yes" }],
        ["put", "/api/global-ledger/pins", { accountKey: key, pinned: true, groupId: "nope" }],
        ["put", "/api/global-ledger/pins", { accountKey: key, pinned: true, extra: 1 }],
        ["patch", "/api/global-ledger/pins", { accountKey: key }],
        ["put", "/api/global-ledger/groups", { action: "create", name: "   " }],
        ["put", "/api/global-ledger/groups", { action: "rename", groupId: "x", name: "A" }],
        ["put", "/api/global-ledger/groups", { action: "archive", groupId: MISSING_GROUP }],
      ] as const;
      for (const [method, path, body] of bad) {
        expect((await w.agent[method](path).send(body)).status, JSON.stringify(body)).toBe(400);
      }
    }));

  it("shows only valid pins from companies whose ledgers the user may read", () =>
    withFactoryWorld(async (w) => {
      const { key } = await erpWorld(w);
      const pos = await memberCompany(w, "P", "POS");
      const stranger = await memberCompany(w, "S", null);
      const groupA = "00000000-0000-4000-8000-00000000000a";
      const groupB = "00000000-0000-4000-8000-00000000000b";
      await setting(w, GROUP + groupB, "agents");
      await setting(w, GROUP + groupA, "Agents");
      await setting(w, GROUP + "00000000-0000-4000-8000-00000000000c", "  ");
      await setting(w, GROUP + "not-a-group", "Broken");
      await setting(w, PIN + key, groupB);
      await setting(w, PIN + `${w.companyId}:ledger:9`, MISSING_GROUP);
      await setting(w, PIN + `${w.companyId}:fixed-asset:9`, "1");
      await setting(w, PIN + "garbage", "1");
      await setting(w, PIN + `${pos}:ledger:1`, "1");
      await setting(w, PIN + `${stranger}:ledger:1`, "1");

      expect(await pins(w)).toEqual({
        groups: [
          { id: groupA, name: "Agents" },
          { id: groupB, name: "agents" },
        ],
        pins: [
          { accountKey: key, groupId: groupB },
          { accountKey: `${w.companyId}:ledger:9`, groupId: null },
        ].sort((a, b) => a.accountKey.localeCompare(b.accountKey)),
      });
    }));

  it("refuses pin changes for companies the user cannot manage or reach", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const viewer = await memberCompany(w, "V", "View Only");
      const viewerKey = `${viewer}:ledger:${await addLedger(w, viewer, "VL")}`;
      const stranger = await memberCompany(w, "S", null);
      const strangerKey = `${stranger}:ledger:${await addLedger(w, stranger, "SL")}`;
      await setting(w, PIN + viewerKey, "1");

      for (const accountKey of [viewerKey, strangerKey]) {
        const put = await w.agent.put("/api/global-ledger/pins").send({ accountKey, pinned: true });
        expect(put.status).toBe(403);
        expect(put.body.message).toBe(DENIED);
        expect((await w.agent.patch("/api/global-ledger/pins").send({ accountKey, groupId: null })).status).toBe(403);
      }
    }));
});

describe("Global Ledger workspace refusals", () => {
  it("requires a signed-in user", async () => {
    const app = await rolledBackApp();
    expect((await request(app).get("/api/global-ledger/companies")).status).toBe(401);
  });

  it("refuses a workspace that is not a Global Ledger company type", () =>
    withFactoryWorld(async (w) => {
      for (const path of ["/api/global-ledger/companies", "/api/global-ledger/pins"]) {
        const res = await w.agent.get(path);
        expect(res.status).toBe(403);
        expect(res.body.message).toBe(DENIED);
      }
      expect((await w.agent.get(`/api/global-ledger/${w.companyId}/accounts`)).status).toBe(403);
      const statement = await w.agent
        .get(`/api/global-ledger/${w.companyId}/ledger/1/transactions`)
        .query({ history: "complete", historyCompanyId: String(w.companyId) });
      expect(statement.status).toBe(403);
      for (const [method, path, body] of [
        ["put", "/api/global-ledger/pins", { accountKey: `${w.companyId}:ledger:1`, pinned: true }],
        ["patch", "/api/global-ledger/pins", { accountKey: `${w.companyId}:ledger:1`, groupId: null }],
        ["put", "/api/global-ledger/groups", { action: "create", name: "A" }],
      ] as const) {
        expect((await w.agent[method](path).send(body)).status).toBe(403);
      }
    }));

  it("refuses POS, location-bound, hidden-balance and accounting-disabled users", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const manager = await w.agentFor("Manager");
      expect((await manager.get("/api/global-ledger/companies")).status).toBe(200);

      await w.q(`UPDATE users SET hidden_erp_cost_fields = ARRAY['accounts_balances'] WHERE username LIKE $1`, [
        `${w.tag.toLowerCase()}_u%`,
      ]);
      expect((await manager.get("/api/global-ledger/companies")).status).toBe(403);
      await w.q(`UPDATE users SET hidden_erp_cost_fields = ARRAY['voucher_amounts'] WHERE username LIKE $1`, [
        `${w.tag.toLowerCase()}_u%`,
      ]);
      expect((await manager.get("/api/global-ledger/companies")).status).toBe(403);
      await w.q(`UPDATE users SET hidden_erp_cost_fields = '{}' WHERE username LIKE $1`, [`${w.tag.toLowerCase()}_u%`]);
      await w.q(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Manager', 'mod_accounting', false)`,
        [w.companyId]
      );
      expect((await manager.get("/api/global-ledger/companies")).status).toBe(403);

      await w.q(`UPDATE user_company_roles SET assigned_location_id = $1 WHERE user_id = $2 AND company_id = $3`, [
        w.locationId,
        w.userId,
        w.companyId,
      ]);
      expect((await w.agent.get("/api/global-ledger/companies")).status).toBe(403);
      await w.q(`UPDATE user_company_roles SET assigned_location_id = NULL WHERE user_id = $1`, [w.userId]);
      await w.setRole("POS");
      expect((await w.agent.get("/api/global-ledger/companies")).status).toBe(403);
    }));

  it("lets read-only roles view the list but not change pins or groups", () =>
    withFactoryWorld(async (w) => {
      const { key } = await erpWorld(w);
      // Create Only reads account balances only when the field is opted in.
      await w.q(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Create Only', 'fld_account_balances', true)`,
        [w.companyId]
      );
      for (const role of ["View Only", "Create Only"]) {
        await w.setRole(role);
        const list = await w.agent.get("/api/global-ledger/companies");
        expect(list.status, JSON.stringify(list.body)).toBe(200);
        expect(list.body.canManage).toBe(false);
        expect((await w.agent.put("/api/global-ledger/pins").send({ accountKey: key, pinned: true })).status).toBe(403);
        expect((await w.agent.patch("/api/global-ledger/pins").send({ accountKey: key, groupId: null })).status).toBe(
          403
        );
        expect((await w.agent.put("/api/global-ledger/groups").send({ action: "create", name: "A" })).status).toBe(403);
      }
    }));

  it("refuses a workspace whose membership was removed after sign-in", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      await w.q(`DELETE FROM user_company_roles WHERE user_id = $1 AND company_id = $2`, [w.userId, w.companyId]);
      expect((await w.agent.get("/api/global-ledger/pins")).status).toBe(403);
    }));

  it("lets a Developer read companies without a membership row", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const stranger = await memberCompany(w, "S", null);
      await w.setRole("Developer");
      const res = await w.agent.get("/api/global-ledger/companies");
      expect(res.status).toBe(200);
      expect(res.body.companies.map((c: { id: number }) => c.id)).toContain(w.companyId);
      expect(res.body.companies.map((c: { id: number }) => c.id)).toContain(stranger);
    }));

  it("answers 500 when a source company's permissions cannot be read", async () => {
    // Admin in the workspace reads no role rows; Manager in the source company
    // does. The world's transaction is rolled back afterwards, restoring the table.
    const sourceFailure = (path: (source: number, ledger: number) => [string, Record<string, string>]) =>
      withFactoryWorld(async (w) => {
        await erpWorld(w);
        const source = await memberCompany(w, "M", "Manager");
        const [url, search] = path(source, await addLedger(w, source, "ML"));
        await w.q(`ALTER TABLE role_feature_permissions RENAME TO role_feature_permissions_gl_test`);
        const res = await w.agent.get(`${url}?${new URLSearchParams(search)}`);
        expect(res.status).toBe(500);
        expect(res.body.message).toBe("Unable to load Global Ledger. Please try again.");
      });
    await sourceFailure((source) => [`/api/global-ledger/${source}/accounts`, {}]);
    await sourceFailure((source, ledger) => [
      `/api/global-ledger/${source}/ledger/${ledger}/transactions`,
      { history: "complete", historyCompanyId: String(source) },
    ]);
  });

  it("refuses a non-canonical account key in the pin store", async () => {
    await expect(changeSharedGlobalLedgerPin("1:fixed-asset:2", { groupId: null })).rejects.toThrow(
      "Invalid Global Ledger account key"
    );
  });

  it("answers 500 when the shared settings cannot be read", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      // The world's transaction is rolled back afterwards, restoring the table.
      await w.q(`ALTER TABLE system_settings RENAME TO system_settings_gl_test`);
      const res = await w.agent.put("/api/global-ledger/groups").send({ action: "create", name: "A" });
      expect(res.status).toBe(500);
    }));
});

describe("Global Ledger source-company accounts and statements", () => {
  it("serves another permitted company's accounts and complete ledger statement", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const beta = await memberCompany(w, "B", "Admin");
      const ledger = await addLedger(w, beta, "BL");

      const accounts = await w.agent.get(`/api/global-ledger/${beta}/accounts`);
      expect(accounts.status).toBe(200);
      expect(accounts.headers["cache-control"]).toBe("private, no-store");
      expect(JSON.stringify(accounts.body)).toContain(`Ledger BL`);

      const statement = await w.agent
        .get(`/api/global-ledger/${beta}/ledger/${ledger}/transactions`)
        .query({ history: "complete", historyCompanyId: String(beta), startDate: "2026-01-01" });
      expect(statement.status).toBe(200);
    }));

  it("rejects invalid company, account and statement parameters", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const id = w.companyId;
      for (const target of ["abc", "0", "01", "99999999999999999999"]) {
        const res = await w.agent.get(`/api/global-ledger/${target}/accounts`);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Invalid company.");
      }
      const complete = { history: "complete", historyCompanyId: String(id) };
      for (const path of [`abc/ledger/1`, `${id}/unknown/1`, `${id}/ledger/0`]) {
        const res = await w.agent.get(`/api/global-ledger/${path}/transactions`).query(complete);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Invalid account.");
      }
      const incomplete: Record<string, string>[] = [
        {},
        { history: "page", historyCompanyId: String(id) },
        { history: "complete", historyCompanyId: String(id + 1) },
        { ...complete, limit: "5" },
      ];
      for (const search of incomplete) {
        const res = await w.agent.get(`/api/global-ledger/${id}/ledger/1/transactions?${new URLSearchParams(search)}`);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("A complete source-company statement is required.");
      }
    }));

  it("refuses accounts and statements of companies outside the user's access", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const stranger = await memberCompany(w, "S", null);
      const ledger = await addLedger(w, stranger, "SL");
      expect((await w.agent.get(`/api/global-ledger/${stranger}/accounts`)).status).toBe(403);
      const statement = await w.agent
        .get(`/api/global-ledger/${stranger}/ledger/${ledger}/transactions`)
        .query({ history: "complete", historyCompanyId: String(stranger) });
      expect(statement.status).toBe(403);
      expect(statement.body.message).toBe(DENIED);
    }));
});
