import { businessWrites, writeRules } from "./businessWrites";
import { businessRules } from "./businessReadPolicy";
import { isolatedReports } from "./isolatedReports";
import type { HmdAccountPeriodReportConfig } from "./accountPeriodReportBinding";
import { pressingModules } from "./modulePressing";
import { rentModules } from "./moduleRent";
import { physicalModules, type PhysicalEvidence } from "./modulePhysical";
import { posModules } from "./modulePos";
import { retailModules } from "./moduleRetail";
import { factoryModules } from "./moduleFactory";
import { dispatchModules } from "./moduleDispatch";
import { masterModules } from "./moduleMasters";
import { propertyModules } from "./moduleProperties";
import { isolatedErpReads } from "./isolatedErpReads";
import { createPhase6Purchasing } from "hmd-system-connector/purchasing";
import { createPhase7Inventory } from "hmd-system-connector/inventory";
import { createPhase8Accounting } from "hmd-system-connector/accounting";
import { createPhase9Factory } from "hmd-system-connector/factory";
import { createPhase10Remaining } from "hmd-system-connector/remaining";
import type { IsolatedFileVault } from "hmd-system-connector/mcp/isolated-files";
import type { McpToolDefinition } from "hmd-system-connector/mcp";
import type { Actor, Intent, Json, SecurityCrypto } from "hmd-system-connector/security";
import { canonical } from "hmd-system-connector/security";
import catalog from "./hmd-isolated-operation-policy.json";
import { createHmdPurchaseImportServices } from "./purchaseImportBindings";
import { createHmdLinkedPurchaseServices } from "./linkedPurchaseBindings";
import { createHmdInventoryMutationBindings } from "./inventoryMutationBindings";
import { createHmdLinkedReceiptServices } from "./linkedReceiptBindings";
import { createHmdLinkedReceiptReversalServices } from "./linkedReceiptReversalBindings";
import { createHmdAccountingBindings } from "./accountingBindings";
import { createHmdFactoryMutationBindings } from "./factoryMutationBindings";
import { createHmdPosDraftBindings } from "./posDraftBindings";
import { createHmdRetailSaleBindings } from "./retailSaleBindings";
import { createHmdRetailStockCountBindings } from "./retailStockCountBindings";
import type { IsolatedGrant } from "./isolatedIdentity";

const erpCommit = "b22b2d1ce2e434656546a8f80a3966c745b8d647";
export type Rule = (typeof catalog.operations)[number];
function reviewedCatalog() {
  const reviewed: Rule[] = [...catalog.operations, ...businessRules, ...writeRules];
  const rules = new Map(reviewed.map((rule) => [rule.id, rule]));
  if (
    catalog.schemaVersion !== 1 ||
    catalog.productionEnabled !== false ||
    catalog.defaultDecision !== "deny" ||
    rules.size !== reviewed.length
  )
    throw Error("Invalid operation catalog");
  return rules;
}
export function selectedRules(grants: readonly IsolatedGrant[]) {
  const rules = reviewedCatalog();
  const selected = new Map<string, Rule>();
  for (const grant of grants)
    for (const key of grant.operations) {
      const rule = rules.get(key);
      if (!rule || rule.registration !== "isolated") throw Error("Unreviewed operation");
      if (rule.risk === "sensitive" && !grant.operations.includes(key.replace(/\.post$/, ".preview")))
        throw Error("Missing preview permission");
      selected.set(key, rule);
    }
  return selected;
}
function businessLayers(crypto: SecurityCrypto, vault: IsolatedFileVault, evidence?: PhysicalEvidence) {
  const base = {
    environment: "isolated" as const,
    productionEnabled: false as const,
    erpCommit,
    clock: { now: Date.now },
    crypto,
  };
  const pin = { erpCommit };
  const inventory = createHmdInventoryMutationBindings(pin),
    accounting = createHmdAccountingBindings(pin);
  const physical = physicalModules(evidence);
  const factory = [
    physical.scan,
    ...pressingModules,
    ...createHmdFactoryMutationBindings({ ...pin, physicalEvidence: evidence }),
    ...factoryModules,
    ...dispatchModules,
  ];
  const remaining = [
    physical.count,
    ...rentModules,
    ...posModules,
    ...retailModules,
    ...masterModules,
    ...propertyModules,
    ...createHmdPosDraftBindings(pin),
    ...createHmdRetailSaleBindings(pin),
    ...createHmdRetailStockCountBindings(pin),
  ];
  const layers = [
    businessWrites(crypto),
    createPhase6Purchasing({
      ...base,
      reviewId: "hmd-purchase-multi-v2",
      vault,
      services: createHmdPurchaseImportServices(pin),
      linkedServices: createHmdLinkedPurchaseServices(pin),
    }),
    createPhase7Inventory({
      ...base,
      bindings: inventory,
      reviewId: "hmd-receipt-b22b2d1",
      linkedReceiptServices: createHmdLinkedReceiptServices(pin),
      linkedReceiptReversalReviewId: "hmd-reversal-b22b2d1",
      linkedReceiptReversalServices: createHmdLinkedReceiptReversalServices(pin),
    }),
    createPhase8Accounting({ ...base, bindings: accounting }),
    createPhase9Factory({ ...base, bindings: factory }),
    createPhase10Remaining({ ...base, bindings: remaining }),
  ];
  return layers;
}
export function isolatedRegistry(
  grants: readonly IsolatedGrant[],
  crypto: SecurityCrypto,
  vault: IsolatedFileVault,
  evidence?: PhysicalEvidence,
  period?: HmdAccountPeriodReportConfig
) {
  const rules = selectedRules(grants);
  const layers = businessLayers(crypto, vault, evidence);
  const reads = isolatedErpReads();
  const reports = isolatedReports(new Set(rules.keys()), crypto, period);
  const available: McpToolDefinition<unknown>[] = [
    ...reports.tools,
    ...reads.tools,
    ...layers.flatMap((layer) => layer.tools),
  ];
  const registered = new Map<string, McpToolDefinition<unknown>>();
  for (const tool of available) {
    const d = tool.operation,
      rule = rules.get(d.id);
    if (!rule) continue;
    if (
      registered.has(d.id) ||
      d.reviewed !== true ||
      d.action !== rule.action ||
      d.resource !== rule.resource ||
      d.risk !== rule.risk
    )
      throw Error("HMD descriptor drift: " + d.id);
    registered.set(d.id, tool);
  }
  if (registered.size !== rules.size) throw Error("Missing reviewed ERP binding");
  function match(intent: Intent) {
    const d = registered.get(intent.operationId)?.operation;
    if (
      !d ||
      d.version !== intent.version ||
      d.resource !== intent.resource ||
      d.action !== intent.action ||
      d.risk !== intent.risk
    )
      return null;
    if (canonical(d.parseInput(intent.input)) !== canonical(intent.input)) return null;
    return rules.get(d.id);
  }
  function valid(actor: Actor, intent: Intent) {
    return layers.every((layer) => layer.checkApprovalIntent(actor, intent));
  }
  // Only canonical descriptors above can execute. Their row and field schema
  // checks run before this second projection check. Never accept caller tools.
  function project(intent: Intent, result: unknown): Json {
    if (!match(intent) || intent.risk !== "read") throw Error("Read denied");
    const data: Json = JSON.parse(canonical(result, 512000));
    return layers.reduce<Json>((value, layer) => layer.checkProjection(intent, result, value), data);
  }
  return { reports, tools: [...registered.values()], match, valid, project, projectPage: reads.project };
}
/** What the policy needs from a host's list of operations. */
export type PolicyRegistry = Pick<ReturnType<typeof isolatedRegistry>, "match" | "valid" | "project" | "projectPage">;
