import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PoolClient } from "pg";
import { canonical, type Actor, type Intent, type Json, type SecurityTransaction } from "hmd-system-connector/security";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";

import { businessRules } from "../server/services/hmdConnector/businessReadPolicy";
import { writeRules } from "../server/services/hmdConnector/businessWrites";
import catalog from "../server/services/hmdConnector/hmd-isolated-operation-policy.json";
import { isolatedPolicy, permits } from "../server/services/hmdConnector/isolatedPolicy";
import type { Rule } from "../server/services/hmdConnector/isolatedRegistry";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

type Access = Parameters<typeof permits>[0];
type Identity = Parameters<typeof isolatedPolicy>[0];
type Registry = Parameters<typeof isolatedPolicy>[1];
const crypto = createNodeSecurityCrypto();
const rules: Rule[] = [...catalog.operations, ...businessRules, ...writeRules];
const ruleFor = (id: string) => {
  const rule = rules.find((row) => row.id === id);
  if (!rule) throw new Error(`Unknown operation ${id}`);
  return rule;
};
const without =
  (...blocked: string[]) =>
  (resource: string, action: string) =>
    !blocked.includes(`${resource} ${action}`);

interface Request {
  id: string;
  input?: Json;
  /** Changes to the employee's rights in the asking company, and in the other one. */
  own?: Partial<Access>;
  other?: Partial<Access> | null;
  approver?: string;
  valid?: boolean;
  key?: string;
  stored?: (fingerprint: string, index: string) => Record<string, Json> | null;
  foreignTransaction?: boolean;
}

describe("connector operations are decided from live ERP rights", () => {
  let client: PoolClient;
  let world: IntercompanyTradeWorld;
  let tradeId: number;
  let approver: string;
  let release: (value?: unknown) => void;
  let finished: Promise<unknown>;

  beforeAll(async () => {
    await new Promise<void>((ready, failed) => {
      finished = withRolledBackPool(async (pinned) => {
        client = pinned;
        world = await createIntercompanyTradeWorld(client);
        ({ tradeId } = await world.trade());
        approver = await world.otherUser([
          [world.sourceCompanyId, "Admin"],
          [world.destinationCompanyId, "Admin"],
        ]);
        ready();
        await new Promise((done) => (release = done));
      }).catch(failed);
    });
  });
  afterAll(async () => {
    release();
    await finished;
  });

  function setup(request: Request) {
    const rule = ruleFor(request.id);
    const parent = "phase8.accounting.payment_post";
    const access = (companyId: number, employeeId: string, change: Partial<Access>): Access => ({
      employeeId,
      companyId,
      companyType: companyId === world.sourceCompanyId ? "properties" : "erp",
      grant: { companyId, employeeId, approve: true, operations: [rule.id, `${parent}.preview`, `${parent}.post`] },
      locationId: null,
      role: "Admin",
      can: () => true,
      viewOnly: false,
      hidden: [],
      ...change,
    });
    // The asking company: Properties for linked work, ERP for everything else.
    const linked = rule.resource.startsWith("erp.linked_");
    const [asking, partner] = linked
      ? [world.sourceCompanyId, world.destinationCompanyId]
      : [world.destinationCompanyId, world.sourceCompanyId];
    const identity = {
      allowEnrollmentChange: async () => false,
      resolve: async (_client: PoolClient, employeeId: string, companyId: number) => {
        if (companyId === asking) return access(companyId, employeeId, request.own ?? {});
        if (companyId !== partner || request.other === null) return null;
        return access(companyId, employeeId, request.other ?? {});
      },
    } as Partial<Identity> as Identity;
    const registry = {
      match: (intent: Intent) => (intent.version === "v1" ? rule : null),
      valid: () => request.valid ?? true,
      project: (_intent: Intent, raw: unknown) => ({ projected: raw as Json }),
      projectPage: async (_client: PoolClient, _access: Access, _intent: Intent, raw: unknown) => ({
        page: raw as Json,
      }),
    } as Partial<Registry> as Registry;
    const intent: Intent = {
      operationId: rule.id,
      version: "v1",
      resource: rule.resource,
      action: rule.action as Intent["action"],
      risk: rule.risk as Intent["risk"],
      companyId: asking,
      input: request.input ?? {},
      idempotencyKey: request.key ?? null,
    };
    const actor = { employeeId: world.userId } as Actor;
    const employeeId = world.userId;
    const index = crypto.sha256(canonical({ employeeId, companyId: asking, key: intent.idempotencyKey }));
    const fingerprint = crypto.sha256(canonical({ employeeId, intent }));
    const transaction = {
      context: request.foreignTransaction ? ({} as PoolClient) : client,
      get: async (_table: string, at: string) => (at === index ? (request.stored?.(fingerprint, index) ?? null) : null),
    } as Partial<SecurityTransaction<PoolClient>> as SecurityTransaction<PoolClient>;
    const policy = isolatedPolicy(identity, registry, crypto, () => (request.stored ? transaction : undefined));
    return { policy, intent, actor };
  }
  const decide = async (request: Request) => {
    const { policy, intent, actor } = setup(request);
    if (request.approver) return policy.allowApproval(client, request.approver, actor, intent);
    return policy.allowOperation(client, actor, intent);
  };
  const withoutFeature = async (feature: string, request: Request) => {
    await client.query("SAVEPOINT feature");
    try {
      await client.query(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
           SELECT id, 'Manager', $1, false FROM companies WHERE id = ANY($2)`,
        [feature, [world.sourceCompanyId, world.destinationCompanyId]]
      );
      return await decide({ ...request, own: { role: "Manager" }, other: { role: "Manager" } });
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT feature");
    }
  };

  /** Let the employee see cost prices in this company. */
  const permission = (companyId: number, name: string) =>
    client.query(
      "INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by) VALUES ($1, $2, $3, $1)",
      [world.userId, companyId, name]
    );
  const cost = (companyId: number) => permission(companyId, "inventory.cost.view");

  const linkedOrder = "phase6.purchase.linked.preview";
  const linkedReceipt = "phase7.inventory.linked_receipt.preview";
  const order = "phase6.purchase.preview";
  const posSale = "phase10.remaining.erp_pos_post.preview";
  const to = (change: Record<string, Json> = {}) => ({ destinationCompanyId: world.destinationCompanyId, ...change });

  it("allows a linked purchase order only between Properties and an ERP company the employee may use", async () => {
    expect(await decide({ id: linkedOrder, input: to() })).toBe(true);
    expect(await decide({ id: linkedOrder })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to({ destinationCompanyId: world.sourceCompanyId }) })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to(), own: { companyType: "erp" } })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to(), other: null })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to(), other: { companyType: "retail" } })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to(), other: { viewOnly: true } })).toBe(false);
    expect(await decide({ id: linkedOrder, input: to(), other: { can: without("erp.purchase_orders view") } })).toBe(
      false
    );
    expect(await decide({ id: linkedOrder, input: to(), own: { can: without("erp.purchase_orders view") } })).toBe(
      false
    );
    expect(await decide({ id: linkedOrder, input: to(), other: { locationId: 1 } })).toBe(false);
  });
  it("needs voucher and payment rights to pay the parent with a linked order", async () => {
    const input = to({ parentPayment: { amount: "5.00" } });
    const operations = [linkedOrder, "phase8.accounting.payment_post.preview"];
    const grant = { companyId: world.sourceCompanyId, employeeId: world.userId, operations };
    expect(await decide({ id: linkedOrder, input })).toBe(true);
    expect(await decide({ id: linkedOrder, input, own: { grant } })).toBe(false);
    expect(await decide({ id: linkedOrder, input, own: { grant: { ...grant, operations: [linkedOrder] } } })).toBe(
      false
    );
    for (const action of ["create", "view"])
      expect(await decide({ id: linkedOrder, input, own: { can: without(`erp.vouchers ${action}`) } })).toBe(false);
    const post = { id: "phase6.purchase.linked.post", input: { plan: { request: input } }, approver };
    expect(await decide(post)).toBe(true);
    expect(await decide({ ...post, own: { can: without("erp.vouchers approve") } })).toBe(false);
  });
  it("finds the receiving company of a linked receipt from its active trade", async () => {
    expect(await decide({ id: linkedReceipt, input: { tradeId } })).toBe(true);
    expect(await decide({ id: linkedReceipt, input: { tradeId: 0 } })).toBe(false);
    expect(await decide({ id: linkedReceipt, input: to() })).toBe(false);
    expect(await decide({ id: linkedReceipt, input: { tradeId }, other: { hidden: ["cost"] } })).toBe(false);
  });
  it("needs stock item rights when a purchase brings new articles or codes", async () => {
    const denied = (action: string) => ({ can: without(`erp.stock_items ${action}`) });
    expect(await decide({ id: order, input: { newItems: [1], newAliases: [1] } })).toBe(true);
    expect(await decide({ id: order, input: { newItems: [1] }, own: denied("view") })).toBe(false);
    expect(await decide({ id: order, input: { newItems: [1] }, own: denied("create") })).toBe(false);
    expect(await decide({ id: order, input: { newAliases: [1] }, own: denied("create") })).toBe(true);
    expect(await decide({ id: order, input: { newAliases: [1] }, own: denied("edit") })).toBe(false);
    expect(await decide({ id: order, own: denied("view") })).toBe(true);
    expect(await decide({ id: order, own: { companyType: "retail" } })).toBe(false);
  });
  it("respects features switched off for the role", async () => {
    const input = { newItems: [1] };
    expect(await withoutFeature("page_suppliers", { id: order })).toBe(false);
    expect(await withoutFeature("page_stock_items", { id: order, input })).toBe(false);
    expect(await withoutFeature("page_vouchers", { id: linkedOrder, input: to({ parentPayment: true }) })).toBe(false);
    expect(await withoutFeature("page_vouchers", { id: linkedOrder, input: to() })).toBe(true);
  });
  it("mirrors a sale only into another company with voucher rights in both", async () => {
    const mirrored = { plan: {}, destinationCompanyId: world.sourceCompanyId };
    const erp = { companyType: "erp" };
    expect(await decide({ id: posSale })).toBe(false); // no right to see cost prices
    await cost(world.destinationCompanyId);
    expect(await decide({ id: posSale })).toBe(true);
    expect(await decide({ id: posSale, input: mirrored, other: erp })).toBe(false);
    await cost(world.sourceCompanyId);
    expect(await decide({ id: posSale, input: mirrored, other: erp })).toBe(true);
    expect(await decide({ id: posSale, input: mirrored })).toBe(false); // the partner is no ERP company
    expect(await decide({ id: posSale, input: { destinationCompanyId: "2" }, other: erp })).toBe(false);
    expect(await decide({ id: posSale, input: to(), other: erp })).toBe(false); // itself
    const noVouchers = { can: without("erp.vouchers create") };
    expect(await decide({ id: posSale, input: mirrored, own: noVouchers, other: erp })).toBe(false);
    expect(await decide({ id: posSale, input: mirrored, other: { ...erp, ...noVouchers } })).toBe(false);
  });
  it("reports on two companies only to a member of both who may see costs in both", async () => {
    const id = "phase11.report.hmd_report_intercompany_links";
    const ask = (destinationCompanyId: Json, format = "pdf") => ({
      id,
      input: { filters: { destinationCompanyId }, format },
    });
    const erp = { other: { companyType: "erp" } };
    vi.stubEnv("REPORT_BUILDER_ENABLED", "true");
    await client.query("SAVEPOINT report");
    await client.query("UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1", [world.userId]);
    await client.query("DELETE FROM user_security_permissions WHERE user_id = $1", [world.userId]);
    for (const companyId of [world.sourceCompanyId, world.destinationCompanyId])
      await permission(companyId, "reports.builder.use");
    await cost(world.destinationCompanyId);
    expect(await decide({ ...ask(world.sourceCompanyId), ...erp })).toBe(false);
    await cost(world.sourceCompanyId);
    expect(await decide({ ...ask(world.sourceCompanyId), ...erp })).toBe(true);
    expect(await decide({ ...ask(world.sourceCompanyId, "xlsx"), ...erp })).toBe(true);
    expect(await decide(ask(world.sourceCompanyId))).toBe(false);
    expect(await decide({ ...ask(world.destinationCompanyId), ...erp })).toBe(false);
    expect(await decide({ ...ask(null), ...erp })).toBe(false);
    await client.query("DELETE FROM user_company_roles WHERE user_id = $1 AND company_id = $2", [
      world.userId,
      world.sourceCompanyId,
    ]);
    expect(await decide({ ...ask(world.sourceCompanyId), ...erp })).toBe(false);
    await client.query("ROLLBACK TO SAVEPOINT report");
    vi.unstubAllEnvs();
  });
  it("shows and revokes permissions only for a permission manager", async () => {
    const read = { id: "phase10.remaining.user_permissions" };
    const pages = { id: "phase10.remaining.page_permissions" };
    const revoke = { id: "phase10.remaining.permission_revoke.preview" };
    for (const request of [read, pages, revoke]) expect(await decide(request)).toBe(false);
    await client.query(
      "INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by) VALUES ($1, $2, 'security.permissions.manage', $1)",
      [world.userId, world.destinationCompanyId]
    );
    for (const request of [read, pages, revoke]) expect(await decide(request)).toBe(true);
  });
  it("hides factory work from an employee without factory access", async () => {
    const pay = { id: "phase9.factory.bonus_pay.preview", own: { companyType: "factory" } };
    const before = await decide(pay);
    await client.query("SAVEPOINT profile");
    await client.query(
      "INSERT INTO factory_user_profiles (company_id, user_id, display_name, has_factory_access) VALUES ($1, $2, 'Ann', false)",
      [world.destinationCompanyId, world.userId]
    );
    const after = await decide(pay);
    await client.query("ROLLBACK TO SAVEPOINT profile");
    expect([before, after]).toEqual([true, false]);
  });
  it("lets only another employee approve a prepared sensitive request", async () => {
    const post = { id: "phase6.purchase.post", input: { plan: { request: {} } } };
    expect(await decide({ ...post, approver })).toBe(true);
    expect(await decide({ ...post, approver: world.userId })).toBe(false);
    expect(await decide({ ...post, approver, valid: false })).toBe(false);
    expect(await decide({ id: order, approver })).toBe(false);
  });
  it("replays an expired preview only from its own committed receipt", async () => {
    const receipt = (fingerprint: string) => ({ receiptId: "r1", fingerprint });
    const post = { id: "phase6.purchase.post", input: { plan: { request: {} } }, valid: false, key: "k1" };
    expect(await decide({ ...post, stored: receipt })).toBe(true);
    expect(await decide({ ...post, stored: () => receipt("x".repeat(43)) })).toBe(false);
    expect(await decide({ ...post, stored: () => null })).toBe(false);
    expect(await decide({ ...post, stored: () => ({ receiptId: "r1" }) })).toBe(false);
    expect(await decide({ ...post, stored: receipt, foreignTransaction: true })).toBe(false);
    expect(await decide(post)).toBe(false);
    expect(await decide({ ...post, key: undefined, stored: receipt })).toBe(false);
    expect(await decide({ id: order, valid: false, stored: receipt })).toBe(false);
  });
  it("projects reads that are still allowed and refuses the rest", async () => {
    const page = setup({ id: "phase5.hmd_erp_customers" });
    expect(await page.policy.projectRead(client, page.actor, page.intent, [1])).toEqual({ page: [1] });
    const plain = setup({ id: order });
    expect(await plain.policy.projectRead(client, plain.actor, plain.intent, [1])).toEqual({ projected: [1] });
    const denied = setup({ id: order, own: { hidden: ["cost"] } });
    await expect(denied.policy.projectRead(client, denied.actor, denied.intent, [1])).rejects.toThrow(
      "HMD projection denied"
    );
    const { policy, actor, intent } = setup({ id: order });
    expect(await policy.allowOperation(client, actor, { ...intent, version: "v0" })).toBe(false);
  });

  it.each<[string, Partial<Access>, boolean, boolean]>([
    ["business.factory.bales.delete.post", { role: "Owner", companyType: "factory" }, false, true],
    ["business.factory.bales.delete.post", { role: "Owner", companyType: "factory" }, true, false],
    ["business.factory.bales.edit.post", { role: "Owner", companyType: "factory" }, false, false],
    ["business.factory.bales.edit.post", { companyType: "factory_v2" }, false, true],
    ["business.factory.bales.edit.post", {}, false, false],
    ["business.erp.purchase-orders.edit.edit.post", { role: "Owner" }, false, true],
    ["business.erp.purchase-orders.edit.edit.post", { role: "Admin" }, true, true],
    ["business.erp.purchase-orders.edit.edit.post", { companyType: "retail" }, false, false],
    ["business.pos.role-workspace.approve.post", { role: "POS", locationId: 3 }, false, true],
    ["business.pos.role-workspace.approve.post", { role: "POS" }, false, false],
    ["business.pos.role-workspace.approve.post", {}, true, true],
    ["business.pos.role-workspace.approve.post", { companyType: "retail" }, true, false],
    ["business.erp.parties.create.post", { role: "Create Only" }, false, true],
    ["business.erp.parties.edit.post", { role: "Create Only" }, false, false],
    ["business.erp.parties.create.post", { viewOnly: true }, false, false],
    ["business.erp.containers.git.create.post", { can: without("erp.containers edit") }, false, false],
    ["business.erp.sales.tools.approve.post", { can: without("erp.stock_transfers approve") }, true, false],
    ["business.erp.sales.tools.approve.post", {}, true, true],
  ])("%s for %o (approval %s) is %s", (id, change, approval, allowed) => {
    const grant = { companyId: 1, employeeId: "e", approve: true, operations: [id] };
    const access: Access = {
      employeeId: "e",
      companyId: 1,
      companyType: "erp",
      grant,
      locationId: null,
      role: "Admin",
      can: () => true,
      viewOnly: false,
      hidden: [],
      ...change,
    };
    expect(permits(access, ruleFor(id), approval)).toBe(allowed);
  });
});
