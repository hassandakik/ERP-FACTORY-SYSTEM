import { activeMemberships } from "./linkedReceiptAccess";
import { assignedFactoryPage } from "./businessPageAccess";
import { verifiedMasterCreate } from "./businessDelegation";
import { customOperationAllowed } from "./customOperationAccess";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { withCurrentGrant } from "./accountPeriodReportBinding";
import { allowErpFeatures, allowErpPage } from "./isolatedErpReads";
import { and, eq } from "drizzle-orm";
import { intercompanyTrades } from "@shared/schema";
import {
  canonical,
  type SecurityCrypto,
  type SecurityTransaction,
  type Actor,
  type Intent,
  type Json,
  type PolicyPort,
} from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { connectorTransaction } from "./connectorTransaction";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import type { isolatedIdentity } from "./isolatedIdentity";
import type { isolatedRegistry, Rule } from "./isolatedRegistry";

type Access = NonNullable<Awaited<ReturnType<ReturnType<typeof isolatedIdentity>["resolve"]>>>;
function field(value: Json, key: string): Json {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, key)) return null;
  return (value as Record<string, Json>)[key];
}

function permitsApproval({ grant, can, role, locationId }: Access, rule: Rule, approval: boolean) {
  if (
    approval &&
    (locationId !== null ||
      !grant.approve ||
      !["Owner", "Admin", "Developer"].includes(role) ||
      !can(rule.permission, "approve"))
  )
    return false;
  return true;
}
function destinationRule(rule: Rule) {
  return (
    rule.resource === "pos.role-workspace" &&
    rule.permission === "retail.pos" &&
    rule.requires === "approve" &&
    ["business.pos.role-workspace.approve.preview", "business.pos.role-workspace.approve.post"].includes(rule.id)
  );
}
function permitsModule({ can, role, locationId }: Access, rule: Rule) {
  if (/^phase(9|10|11)\./.test(rule.id) && !can(rule.permission, "view")) return false;
  if (
    rule.features?.length &&
    /^phase(9|10|11)\./.test(rule.id) &&
    (!["Admin", "Developer"].includes(role) || locationId !== null)
  )
    return false;
  if (locationId !== null && !destinationRule(rule) && !rule.id.startsWith("phase10.remaining.")) return false;
  return true;
}
function permitsRemaining({ companyType, locationId }: Access, rule: Rule) {
  if (!rule.id.startsWith("phase10.remaining.")) return true;
  if (rule.resource.startsWith("retail.")) {
    const draft = rule.id.startsWith("phase10.remaining.draft_") || rule.id === "phase10.remaining.pos_draft";
    return companyType === "retail" || (draft && companyType === "erp");
  }
  if (locationId !== null) return false;
  if (rule.resource.startsWith("erp.")) return companyType === "erp";
  if (rule.resource.startsWith("properties.")) return companyType === "properties";
  return true;
}
function businessArea(access: Access, rule: Rule) {
  const area = rule.resource.split(".")[0];
  return area === "factory" ? ["factory", "factory_v2"].includes(access.companyType) : area === access.companyType;
}
function delegatedScope(access: Access, rule: Rule, approval: boolean) {
  if (approval || !businessArea(access, rule) || access.locationId !== null) return false;
  if (hasRolePermission(access.role, "restricted.create_only"))
    return verifiedMasterCreate(rule.resource, rule.requires);
  if (!access.customType || !hasRolePermission(access.role, "company.normal_user")) return false;
  return customOperationAllowed(access.customType, rule);
}
function permitsBusinessCompany(access: Access, rule: Rule, approval: boolean) {
  if (access.viewOnly || !access.can(rule.permission, "view")) return false;
  if (hasRolePermission(access.role, "restricted.create_only") || access.customType)
    return delegatedScope(access, rule, approval);
  if (destinationRule(rule))
    return (
      access.companyType === "erp" &&
      (approval
        ? hasRolePermission(access.role, "company.admin") && access.locationId === null
        : hasRolePermission(access.role, "pos.terminal") && access.locationId !== null)
    );
  return ordinaryBusinessScope(access, rule, approval);
}
function ordinaryBusinessScope(access: Access, rule: Rule, approval: boolean) {
  if (!approval && rule.resource === "erp.purchase-orders.edit" && rule.requires === "edit")
    return access.companyType === "erp" && hasRolePermission(access.role, "company.privileged");
  return ordinaryActor(access, rule, approval);
}
function ordinaryActor(access: Access, rule: Rule, approval: boolean) {
  const ownerRemoval =
    !approval &&
    hasRolePermission(access.role, "company.owner") &&
    rule.resource === "factory.bales" &&
    rule.permission === "factory.bales" &&
    rule.requires === "delete" &&
    ["business.factory.bales.delete.preview", "business.factory.bales.delete.post"].includes(rule.id);
  if (!hasRolePermission(access.role, "company.admin") && !ownerRemoval) return false;
  return businessArea(access, rule);
}
function permitsCompany(access: Access, rule: Rule, approval: boolean) {
  if (rule.id.startsWith("business.")) return permitsBusinessCompany(access, rule, approval);
  if (rule.id.startsWith("phase11.")) {
    const group = rule.permission.split(".")[0];
    if (group === "factory" ? !["factory", "factory_v2"].includes(access.companyType) : group !== access.companyType)
      return false;
  }
  if (rule.id.startsWith("phase9.factory.") && !["factory", "factory_v2"].includes(access.companyType)) return false;
  return true;
}
function verifiedCreate(rule: Rule) {
  return rule.id.startsWith("business.") && verifiedMasterCreate(rule.resource, rule.requires);
}
function permitsAction(access: Access, rule: Rule) {
  const { grant, can, role } = access;
  if (!extraRights(can, rule)) return false;
  if (!grant.operations.includes(rule.id) || !can(rule.permission, rule.action) || !can(rule.permission, rule.requires))
    return false;
  if (
    access.hidden.length > 0 ||
    ((access.viewOnly || (hasRolePermission(role, "restricted.create_only") && !verifiedCreate(rule))) &&
      rule.requires !== "view")
  )
    return false;
  return true;
}
export function permits(access: Access, rule: Rule, approval: boolean) {
  return (
    permitsAction(access, rule) &&
    customOperationAllowed(access.customType, rule) &&
    permitsApproval(access, rule, approval) &&
    permitsModule(access, rule) &&
    permitsRemaining(access, rule) &&
    permitsCompany(access, rule, approval)
  );
}
type Scope = { client: PoolClient; id: string; intent: Intent; access: Access; rule: Rule; approval: boolean };
async function privilegedPermissions({ client, id, intent, rule }: Scope) {
  if (rule.features?.includes("fld_cost_price")) {
    const cost = await client.query(
      "select 1 from user_security_permissions where company_id=$1 and user_id=$2 and permission='inventory.cost.view' for share",
      [intent.companyId, id]
    );
    if (cost.rowCount !== 1) return false;
  }
  if (
    rule.id.includes("permission_revoke") ||
    rule.id.endsWith(".user_permissions") ||
    rule.id.endsWith(".page_permissions")
  ) {
    const right = await client.query(
      "select 1 from user_security_permissions where company_id=$1 and user_id=$2 and permission='security.permissions.manage' for share",
      [intent.companyId, id]
    );
    if (right.rowCount !== 1) return false;
  }
  return true;
}
async function permitsFeatures(scope: Scope) {
  const { client, access, rule } = scope;
  if (!/^(phase9|phase10|phase11|business)\./.test(rule.id) || !rule.features?.length) return true;
  if (
    !(await allowErpFeatures(
      client,
      access,
      rule.features,
      rule.id.startsWith("business.") && scope.approval,
      verifiedCreate(rule)
    ))
  )
    return false;
  return factoryFeatures(scope);
}
async function factoryFeatures(scope: Scope) {
  const { client, id, intent, access, rule } = scope;
  if (
    rule.id.startsWith("phase9.") ||
    rule.permission.startsWith("factory.") ||
    (rule.id.startsWith("business.") && rule.resource.startsWith("factory."))
  ) {
    const denied = await client.query(
      "select 1 from factory_user_profiles where company_id=$1 and user_id=$2 and (not has_factory_access or hide_all_costs or cardinality(hidden_cost_fields)>0) for share",
      [intent.companyId, id]
    );
    if (denied.rowCount) return false;
    const delegated = access.customType || hasRolePermission(access.role, "restricted.create_only");
    if (rule.id.startsWith("business.") && delegated) return assignedFactoryPage(client, access, rule.resource);
  }
  return privilegedPermissions(scope);
}
async function permitsErp({ client, access, rule, approval }: Scope) {
  if (/^phase[678]\./.test(rule.id)) {
    if (
      !access.can(rule.permission, "view") ||
      !(await allowErpFeatures(client, access, rule.features ?? [], approval))
    )
      return false;
    if (!["erp.linked_receipts", "erp.linked_purchase_orders"].includes(rule.resource) && access.companyType !== "erp")
      return false;
  }
  return true;
}
async function linkedDestination(client: PoolClient, intent: Intent, rule: Rule, request: Json) {
  let destination = field(request, "destinationCompanyId");
  if (rule.resource === "erp.linked_receipts") {
    const trade = field(request, "tradeId");
    if (typeof trade !== "number") return false;
    const [pair] = await connectorTransaction(client)
      .select({ destination: intercompanyTrades.destinationCompanyId })
      .from(intercompanyTrades)
      .where(
        and(
          eq(intercompanyTrades.id, trade),
          eq(intercompanyTrades.sourceCompanyId, intent.companyId),
          eq(intercompanyTrades.state, "active")
        )
      )
      .for("share");
    destination = pair?.destination ?? null;
  }
  return destination;
}
async function destinationAllowed(identity: ReturnType<typeof isolatedIdentity>, scope: Scope, destination: number) {
  const { client, id, rule, approval } = scope;
  const other = await identity.resolve(client, id, destination);
  if (
    other?.companyType !== "erp" ||
    !permits(other, rule, approval) ||
    !other.can(rule.permission, "view") ||
    !(await allowErpFeatures(client, other, rule.features ?? [], approval))
  )
    return false;
  return permitsFeatures({ ...scope, access: other, intent: { ...scope.intent, companyId: destination } });
}
async function permitsPurchaseExtensions(scope: Scope, request: Json) {
  const { rule } = scope;
  if (rule.resource === "erp.linked_purchase_orders" && field(request, "parentPayment")) {
    if (!(await permitsParentPayment(scope))) return false;
  }
  return permitsNewStock(scope, request);
}
async function permitsDestination(identity: ReturnType<typeof isolatedIdentity>, scope: Scope) {
  const { intent, access, rule } = scope;
  const payload = rule.id.startsWith("business.") ? intent.input : field(intent.input, "plan");
  const request = rule.risk === "sensitive" ? field(payload, "request") : intent.input;
  if (rule.id.startsWith("phase10.remaining.erp_pos_post.")) {
    if (!(await permitsPosDestination(identity, scope, request))) return false;
  }
  if (!(await permitsPurchaseExtensions(scope, request))) return false;
  if (access.locationId !== null && field(request, "locationId") !== access.locationId) return false;
  return permitsLinkedDestination(identity, scope, request);
}
export function isolatedPolicy(
  identity: ReturnType<typeof isolatedIdentity>,
  registry: ReturnType<typeof isolatedRegistry>,
  crypto: SecurityCrypto,
  current: () => SecurityTransaction<PoolClient> | undefined
): PolicyPort<PoolClient> {
  async function reportScope(context: Scope) {
    const { intent, id, rule, access, client } = context;
    const pdf = field(intent.input, "format") === "pdf";
    if (pdf && !(await allowErpFeatures(client, access, ["exp_pdf"]))) return false;
    if (rule.resource === "accounting.intercompany") {
      if (!(await permitsReportDestination(identity, context, pdf))) return false;
    }
    return withCurrentGrant({ ownerCompanyId: intent.companyId }, { employeeId: id }, async () => true);
  }
  async function scope(client: PoolClient, id: string, intent: Intent, approval: boolean) {
    const rule = registry.match(intent);
    if (!rule) return false;
    const access = await identity.resolve(client, id, intent.companyId);
    if (!access || !permits(access, rule, approval)) return false;
    const tx = connectorTransaction(client);
    await assertTransactionCompanyScope(tx, intent.companyId);
    const context = { client, id, intent, access, rule, approval };
    if (!(await permitsFeatures(context))) return false;
    if (rule.id.startsWith("phase11.")) return reportScope(context).catch(() => false);
    if (rule.id.startsWith("phase5.")) return allowErpPage(client, access, intent);
    return (await permitsErp(context)) && (await permitsDestination(identity, context));
  }
  async function allowOperation(client: PoolClient, actor: Actor, intent: Intent) {
    if (!(await scope(client, actor.employeeId, intent, false))) return false;
    if (registry.valid(actor, intent)) return true;
    // An expired in-memory preview cannot authorize work. After restart, the
    // kernel can still replay the exact committed receipt locked by this same
    // transaction. It checks the fingerprint again before returning the receipt.
    if (
      intent.risk !== "sensitive" ||
      !intent.idempotencyKey ||
      !/^(phase[6789]|phase10|business)\./.test(intent.operationId)
    )
      return false;
    const tx = current();
    if (!tx || tx.context !== client) return false;
    const employeeId = actor.employeeId;
    const index = crypto.sha256(canonical({ employeeId, companyId: intent.companyId, key: intent.idempotencyKey }));
    const previous = await tx.get("idempotency", index);
    return (
      typeof previous?.receiptId === "string" &&
      typeof previous.fingerprint === "string" &&
      crypto.equal(previous.fingerprint, crypto.sha256(canonical({ employeeId, intent })))
    );
  }
  return {
    allowEnrollmentChange: identity.allowEnrollmentChange,
    allowOperation,
    async allowApproval(client, id, actor, intent) {
      return (
        id !== actor.employeeId &&
        intent.risk === "sensitive" &&
        registry.valid(actor, intent) &&
        (await scope(client, id, intent, true))
      );
    },
    async projectRead(client, actor, intent, raw) {
      if (!(await allowOperation(client, actor, intent))) throw Error("HMD projection denied");
      if (intent.operationId.startsWith("phase5.")) {
        const access = await identity.resolve(client, actor.employeeId, intent.companyId);
        const rule = registry.match(intent);
        if (!rule || !access || !permits(access, rule, false)) throw Error("ERP page revoked");
        return registry.projectPage(client, access, intent, raw);
      }
      return registry.project(intent, raw);
    },
  };
}

async function permitsParentPayment({ client, access, approval }: Scope) {
  if (
    !access.grant.operations.includes("phase8.accounting.payment_post.preview") ||
    !access.grant.operations.includes("phase8.accounting.payment_post.post") ||
    (approval && !access.can("erp.vouchers", "approve")) ||
    !access.can("erp.vouchers", "create") ||
    !access.can("erp.vouchers", "view") ||
    !(await allowErpFeatures(client, access, [
      "mod_accounting",
      "page_accounts",
      "page_vouchers",
      "act_create_voucher",
      "fld_account_balances",
      "fld_bank_balance",
      "fld_customer_balance",
      "fld_supplier_balance",
    ]))
  )
    return false;

  return true;
}

async function permitsPosDestination(identity: ReturnType<typeof isolatedIdentity>, scope: Scope, request: Json) {
  const { client, intent, access } = scope;
  const d = field(request, "destinationCompanyId");
  if (d != null) {
    if (typeof d !== "number" || d === intent.companyId || !(await destinationAllowed(identity, scope, d)))
      return false;
    const other = await identity.resolve(client, scope.id, d);
    if (!other) return false;
    for (const member of [access, other]) {
      if (!canPostMirror(member, scope.approval)) return false;
      if (!(await allowErpFeatures(client, member, mirrorFeatures, scope.approval))) return false;
    }
  }

  return true;
}

async function permitsReportDestination(identity: ReturnType<typeof isolatedIdentity>, context: Scope, pdf: boolean) {
  const { intent, client, id } = context;
  const d = field(field(intent.input, "filters"), "destinationCompanyId");
  if (typeof d !== "number" || d === intent.companyId || !(await destinationAllowed(identity, context, d)))
    return false;
  const other = await identity.resolve(client, id, d);
  if (!other || !(await privilegedPermissions({ ...context, intent: { ...intent, companyId: d } }))) return false;
  if (pdf && !(await allowErpFeatures(client, other, ["exp_pdf"]))) return false;
  if (!(await withCurrentGrant({ ownerCompanyId: d }, { employeeId: id }, async () => true))) return false;

  return true;
}

async function permitsNewStock({ rule, access, client }: Scope, request: Json) {
  if (rule.id.startsWith("phase6.purchase.") && (field(request, "newItems") || field(request, "newAliases"))) {
    if (!access.can("erp.stock_items", "view") || !(await allowErpFeatures(client, access, ["page_stock_items"])))
      return false;
    if (field(request, "newItems") && !access.can("erp.stock_items", "create")) return false;
    if (field(request, "newAliases") && !access.can("erp.stock_items", "edit")) return false;
  }
  return true;
}

async function permitsLinkedDestination(identity: ReturnType<typeof isolatedIdentity>, scope: Scope, request: Json) {
  const { client, intent, access, rule } = scope;
  if (rule.resource === "erp.linked_receipts" || rule.resource === "erp.linked_purchase_orders") {
    if (access.companyType !== "properties") return false;
    const destination = await linkedDestination(client, intent, rule, request);
    if (typeof destination !== "number" || destination === intent.companyId) return false;
    const pair = await activeMemberships(connectorTransaction(client), { employeeId: scope.id }, [
      intent.companyId,
      destination,
    ]);
    if (pair.length !== 2) return false;
    return destinationAllowed(identity, scope, destination);
  }
  return true;
}

const mirrorFeatures = ["mod_accounting", "page_vouchers", "act_create_voucher"] as const;

export function canPostMirror(member: Pick<Access, "can">, approval: boolean) {
  return (
    member.can("erp.vouchers", "view") &&
    member.can("erp.vouchers", "create") &&
    (!approval || member.can("erp.vouchers", "approve"))
  );
}

function extraRights(can: Access["can"], rule: Rule) {
  if (rule.resource === "erp.containers.git" && !can("erp.containers", "edit")) return false;
  if (
    rule.id.startsWith("business.erp.sales.tools.approve.") &&
    (!can("erp.stock_transfers", "view") || !can("erp.stock_transfers", "approve"))
  )
    return false;
  return true;
}
