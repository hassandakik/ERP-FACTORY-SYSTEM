import { canonical, type Intent, type Json } from "hmd-system-connector/security";
import business from "../business-reads.json";
import manifest from "../hmd-isolated-erp-reads.json";
import operationPolicy from "../hmd-isolated-operation-policy.json";
import { businessRules } from "../businessReadPolicy";
import { isolatedErpReads } from "../isolatedErpReads";
import type { PolicyRegistry, Rule } from "../isolatedRegistry";

const MODE = "live-read-only";

/** Every ERP page the connector can show. Exports, previews and writes stay out. */
export const liveOperations: readonly string[] = Object.freeze(
  [...manifest.bindings, ...business].filter((b) => b.action === "view").map((b) => "phase5." + b.name)
);

function liveRules() {
  const rules = new Map<string, Rule>();
  for (const rule of [...operationPolicy.operations, ...businessRules]) {
    if (!liveOperations.includes(rule.id)) continue;
    if (rules.has(rule.id) || rule.risk !== "read" || rule.action !== "view" || rule.requires !== "view")
      throw new Error("live_page_not_a_view", { cause: rule.id });
    rules.set(rule.id, rule);
  }
  if (rules.size !== liveOperations.length) throw new Error("live_page_without_rule");
  return rules;
}

/** The tools of the live site. None of the writing layers is even loaded here. */
export function liveRegistry(): PolicyRegistry & Pick<ReturnType<typeof isolatedErpReads>, "tools"> {
  const rules = liveRules();
  const reads = isolatedErpReads(MODE);
  const operations = new Map(reads.tools.map(({ operation }) => [operation.id, operation]));
  if (operations.size !== rules.size) throw new Error("live_page_without_rule");
  for (const [id, operation] of operations) {
    const rule = rules.get(id);
    if (!rule || operation.resource !== rule.resource || operation.action !== rule.action || operation.risk !== "read")
      throw new Error("live_page_differs_from_rule", { cause: id });
  }

  function match(intent: Intent) {
    const operation = operations.get(intent.operationId);
    const same =
      operation?.version === intent.version &&
      operation.resource === intent.resource &&
      operation.action === intent.action &&
      operation.risk === intent.risk;
    if (!same || canonical(operation.parseInput(intent.input)) !== canonical(intent.input)) return null;
    return rules.get(intent.operationId);
  }
  function project(): Json {
    // Pages are projected by projectPage. No other operation exists on the live site.
    throw new Error("live_page_unknown");
  }
  return { tools: reads.tools, match, valid: () => true, project, projectPage: reads.project };
}
