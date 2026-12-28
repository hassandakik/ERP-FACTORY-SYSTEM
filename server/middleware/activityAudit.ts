import type { Request } from "express";
import { logger } from "../lib/logger";
import { resolveActiveCompanyId } from "../routes/helpers/resolveActiveCompanyId";
import { logAudit } from "../services/helpers/auditWriteAdapter";
import { asRecord } from "@shared/typeGuards";
import { compactStructuredItems, type ActivityAuditMatch } from "./activityAuditHelpers";

function parseRouteId(path: string): number | null {
  const values = path.match(/\/(\d+)(?:\/|$)/g);
  if (!values?.length) return null;
  const value = Number(values[values.length - 1].replace(/\//g, ""));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function compactChanges(
  body: unknown,
  extra?: Record<string, unknown>
): Record<string, { old: unknown; new: unknown }> | null {
  const safeKeys = [
    "status",
    "reason",
    "amount",
    "currency",
    "fxRate",
    "exchangeRate",
    "chargeDate",
    "date",
    "referenceNumber",
    "newReferenceNumber",
    "prefix",
    "pattern",
    "replacement",
    "affectedRows",
    "updated",
    "skipped",
    "scope",
    "mode",
  ];
  const source = asRecord(body);
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  for (const key of safeKeys) {
    const value = source?.[key];
    if (value === undefined || value === null || typeof value === "object") continue;
    changes[key] = { old: null, new: typeof value === "string" ? value.slice(0, 160) : value };
  }
  for (const key of ["items", "lines", "lineItems", "affectedItems"] as const) {
    const compacted = compactStructuredItems(source?.[key]);
    if (compacted) changes[key] = { old: null, new: compacted };
  }
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null) changes[key] = { old: null, new: value };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

function classifySuccessfulActivity(req: Request): ActivityAuditMatch | null {
  const method = req.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return null;
  const path = req.path.toLowerCase();
  const id = parseRouteId(path);
  const activity = { method, path, id, body: req.body || {} };
  return (
    deliveryActivity(activity) ??
    posActivity(activity) ??
    repairActivity(activity) ??
    offloadActivity(activity) ??
    chargeActivity(activity) ??
    baleActivity(activity) ??
    null
  );
}
type Activity = { method: string; path: string; id: number | null; body: Request["body"] };
function deliveryActivity({ path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (path.includes("/api/factory/customer-orders/") && path.includes("whatsapp") && !path.includes("preview")) {
    return {
      action: "send_whatsapp",
      tableName: "factory_customer_orders",
      recordId: id,
      recordIdentifier: `Customer order #${id ?? "unknown"}`,
      changes: compactChanges(body, { delivery: "whatsapp" }),
    };
  }
  if (path.includes("/api/factory/customer-orders/") && path.includes("email") && !path.includes("preview")) {
    return {
      action: "send_email",
      tableName: "factory_customer_orders",
      recordId: id,
      recordIdentifier: `Customer order #${id ?? "unknown"}`,
      changes: compactChanges(body, { delivery: "email" }),
    };
  }
}
function posActivity({ method, path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (!path.includes("/api/pos/") && !path.includes("/api/factory/pos/")) return;
  const action = posAction(method, path);
  if (!action) return;
  return {
    action,
    tableName: "pos_sales",
    recordId: id,
    recordIdentifier: `POS sale${action === "update" ? " payment" : ""} #${id ?? "unknown"}`,
    changes: compactChanges(body),
  };
}
function posAction(method: string, path: string) {
  if (path.includes("return")) return "return";
  if (path.includes("void")) return "void";
  if (path.includes("cancel")) return "cancel";
  if (method === "DELETE" && path.includes("sale")) return "delete";
  if (path.includes("payment") && ["PATCH", "PUT", "POST"].includes(method)) return "update";
}
function repairActivity({ path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (
    ["dry-run", "dryrun", "preview", "diagnostic"].some((token) => path.includes(token)) ||
    !path.includes("/api/factory/")
  )
    return;
  if (!["recalc", "repair", "replay"].some((token) => path.includes(token))) return;
  if (!path.includes("apply") && body?.apply !== true && body?.dryRun !== false) return;
  if (path.includes("recalc")) {
    return {
      action: "recalculate",
      tableName: "factory_raw_stock",
      recordId: id,
      recordIdentifier: `Factory recalculation${id ? ` #${id}` : ""}`,
      changes: compactChanges(body, { mode: "apply" }),
    };
  }
  const tableName = repairTable(path);
  return {
    action: "repair",
    tableName,
    recordId: id,
    recordIdentifier: `Factory repair${id ? ` #${id}` : ""}`,
    changes: compactChanges(body, { mode: "apply" }),
  };
}

function repairTable(path: string) {
  return path.includes("fx")
    ? "factory_fx_repairs"
    : path.includes("landed") || path.includes("cost")
      ? "factory_landed_cost_repairs"
      : "factory_repairs";
}
function offloadActivity({ method, path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (path.includes("post-offload") || path.includes("post_offload")) {
    const action = method === "DELETE" ? "delete" : method === "POST" ? "create" : "update";
    return {
      action,
      tableName: "factory_post_offload_charges",
      recordId: id,
      recordIdentifier: `Post-offload charge #${id ?? "unknown"}`,
      changes: compactChanges(body),
    };
  }
  if (path.includes("offload") && path.includes("reverse")) {
    return {
      action: "reverse",
      tableName: "factory_containers",
      recordId: id,
      recordIdentifier: `Container/offload #${id ?? "unknown"}`,
      changes: compactChanges(body),
    };
  }
}
function chargeActivity({ method, path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (
    path.includes("/api/factory/") &&
    ["commission", "freight", "extra-charge", "other-charge"].some((token) => path.includes(token))
  ) {
    const action = method === "DELETE" ? "delete" : method === "POST" ? "create" : "update";
    const tableName = path.includes("commission")
      ? "factory_container_commissions"
      : path.includes("freight")
        ? "factory_container_freight"
        : "factory_container_extra_charges";
    return {
      action,
      tableName,
      recordId: id,
      recordIdentifier: `Container adjustment #${id ?? "unknown"}`,
      changes: compactChanges(body),
    };
  }
}
function baleActivity({ method, path, id, body }: Activity): ActivityAuditMatch | undefined {
  if (!path.includes("/api/factory/bale")) return;
  const action = baleAction(method, path);
  if (!action) return;
  const identifier = ["merge", "split"].includes(action)
    ? `Bale ${action}${id ? ` #${id}` : ""}`
    : String(body?.referenceNumber || body?.barcode || `Bale #${id ?? "unknown"}`);
  return {
    action: action === "merge" ? "update" : action === "split" ? "create" : action,
    tableName: "factory_bales",
    recordId: id,
    recordIdentifier: identifier,
    changes: compactChanges(body, baleOperation(action)),
  };
}
function baleAction(method: string, path: string) {
  if (path.includes("relabel") || path.includes("recode")) return "update";
  if (["restore", "re-entry", "reentry"].some((token) => path.includes(token))) return "restore";
  if (path.includes("merge")) return "merge";
  if (path.includes("split")) return "split";
  if (method === "DELETE") return "delete";
}

export function writeSuccessfulActivityAudit(req: Request, statusCode: number): void {
  if (statusCode < 200 || statusCode >= 400) return;
  const match = classifySuccessfulActivity(req);
  if (!match) return;
  const session = req.session;
  const userId = session?.userId || req.user?.id;
  const companyId = resolveActiveCompanyId(req);
  if (!userId || !companyId) return;

  void logAudit({
    userId,
    username: session?.username || String(userId),
    companyId,
    action: match.action,
    tableName: match.tableName,
    recordId: match.recordId,
    recordIdentifier: match.recordIdentifier,
    changes: match.changes,
  }).catch((error: unknown) => {
    logger.warn("Activity audit write failed after successful request", {
      module: "activity-audit",
      action: match.action,
      path: req.path,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

function baleOperation(action: string) {
  if (action === "update") return { operation: "relabel" };
  if (["merge", "split"].includes(action)) return { operation: action };
}
