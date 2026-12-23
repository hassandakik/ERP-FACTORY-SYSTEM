import { customRead } from "./businessPageAccess";
import { delegatedMaster } from "./businessDelegation";
import type { CustomUserType } from "@shared/customUserTypes";
import { customDataReadAllowed } from "@shared/customDataReadPolicy";
import { projectedMasterPage } from "@shared/customFinancialFields";
import type { Rule } from "./isolatedRegistry";
import manifest from "./hmd-isolated-erp-reads.json";

const pages = new Map(manifest.bindings.map((b) => ["phase5." + b.name, b]));

export function customOperationAllowed(entry: CustomUserType | undefined, rule: Rule) {
  if (!entry) return true;
  if (rule.id.startsWith("business.")) return delegatedMaster(entry, rule.resource, rule.requires);
  const read = customRead(entry, rule.id);
  if (read !== undefined) return read;
  const page = pages.get(rule.id);
  if (page) return pageAllowed(entry, rule, page);
  return otherAllowed(entry, rule);
}

type Page = (typeof manifest.bindings)[number];
function pageAllowed(entry: CustomUserType, rule: Rule, page: Page) {
  // A list GET cannot prove an explicit selection for a separate data export.
  if (page.action === "export" && entry.pageActionSignatures !== undefined) return false;
  if (
    page.action !== rule.action ||
    rule.requires !== page.action ||
    !page.features.every((key) => entry.grants.includes(key))
  )
    return false;
  if (entry.maskFinancialFields && !safeProjection(entry, page)) return false;
  return customDataReadAllowed(entry, [page.routeId], false);
}
function safeProjection(entry: CustomUserType, page: Page) {
  const master = projectedMasterPage(page.routeId.replace(/#\d+$/, ""));
  if (
    !entry.strictDataReads ||
    master !== page.features[0] ||
    !page.fields.every((field) => ["code", "name", "uom"].includes(field))
  )
    return false;
  return true;
}
function otherAllowed(entry: CustomUserType, rule: Rule) {
  if (unmappedRead(entry, rule)) return false;
  // Previews carry the posting prerequisite too. A matching verb alone cannot
  // enforce record age, ownership, or an exact page action selection.
  if (rule.requires !== "view" && (entry.businessActions !== undefined || entry.pageActionSignatures !== undefined))
    return false;
  return rule.features?.every((key) => entry.grants.includes(key)) ?? true;
}
function unmappedRead(entry: CustomUserType, rule: Rule) {
  // No route equivalent means we cannot prove scope or apply field projections.
  if (entry.strictDataReads || entry.maskFinancialFields || entry.customRoutePaths !== undefined) return true;
  if (
    entry.factoryPages !== undefined &&
    (rule.resource.startsWith("factory.") || rule.id.startsWith("phase9.factory."))
  )
    return true;
  return false;
}
