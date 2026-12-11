import type { QueryClient } from "@tanstack/react-query";
import { queryPathname } from "./frontendDataArchitecture";
import { API } from "@/lib/api/endpoints";

type JsonRecord = Record<string, unknown>;
type ReferenceMutationKind = "list" | "object";

interface ReferenceMutationRule {
  path: RegExp;
  queryPath: string;
  kind: ReferenceMutationKind;
  payloadKeys: readonly string[];
}

interface ProfiledListInvalidationRule {
  path: RegExp;
  queryPath: string;
}

const PROFILED_LIST_INVALIDATION_RULES: readonly ProfiledListInvalidationRule[] = [
  { path: /^\/api\/ledger-accounts(?:\/|$)/, queryPath: API.ledgerAccounts.list.path },
  { path: /^\/api\/factory\/workers(?:\/|$)/, queryPath: API.factory.workers.path },
  { path: /^\/api\/factory\/bale-products(?:\/|$)/, queryPath: API.factory.baleProducts.path },
  { path: /^\/api\/factory\/mix-batches(?:\/|$)/, queryPath: API.factory.mixBatches.path },
];

const REFERENCE_MUTATION_RULES: readonly ReferenceMutationRule[] = [
  {
    path: /^\/api\/locations(?:\/\d+)?\/?$/,
    queryPath: API.locations.list.path,
    kind: "list",
    payloadKeys: ["location", "item", "data"],
  },
  {
    path: /^\/api\/suppliers(?:\/\d+)?\/?$/,
    queryPath: API.suppliers.list.path,
    kind: "list",
    payloadKeys: ["supplier", "item", "data"],
  },
  {
    path: /^\/api\/customers(?:\/\d+)?\/?$/,
    queryPath: API.customers.list.path,
    kind: "list",
    payloadKeys: ["customer", "item", "data"],
  },
  {
    path: /^\/api\/employees(?:\/\d+)?\/?$/,
    queryPath: API.employees.list.path,
    kind: "list",
    payloadKeys: ["employee", "item", "data"],
  },
  {
    path: /^\/api\/stock-groups(?:\/\d+)?\/?$/,
    queryPath: API.stockGroups.list.path,
    kind: "list",
    payloadKeys: ["stockGroup", "group", "item", "data"],
  },
  {
    path: /^\/api\/stock-categories(?:\/\d+)?\/?$/,
    queryPath: "/api/stock-categories",
    kind: "list",
    payloadKeys: ["category", "item", "data"],
  },
  {
    path: /^\/api\/stock-grades(?:\/\d+)?\/?$/,
    queryPath: "/api/stock-grades",
    kind: "list",
    payloadKeys: ["grade", "item", "data"],
  },
  {
    path: /^\/api\/factory\/workers(?:\/\d+(?:\/reactivate)?)?\/?$/,
    queryPath: API.factory.workers.path,
    kind: "list",
    payloadKeys: ["worker", "item", "data"],
  },
  {
    path: /^\/api\/factory\/bale-products(?:\/\d+)?\/?$/,
    queryPath: API.factory.baleProducts.path,
    kind: "list",
    payloadKeys: ["product", "item", "data"],
  },
  {
    path: /^\/api\/factory\/worker-categories(?:\/\d+)?\/?$/,
    queryPath: "/api/factory/worker-categories",
    kind: "list",
    payloadKeys: ["category", "item", "data"],
  },
  {
    path: /^\/api\/company-settings\/?$/,
    queryPath: "/api/company-settings",
    kind: "object",
    payloadKeys: ["settings", "data"],
  },
  {
    path: /^\/api\/factory\/settings\/?$/,
    queryPath: API.factory.settings.path,
    kind: "object",
    payloadKeys: ["settings", "data"],
  },
  {
    path: /^\/api\/user\/preferences\/?$/,
    queryPath: "/api/user/preferences",
    kind: "object",
    payloadKeys: ["preferences", "data"],
  },
];

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function entityId(value: unknown): string | number | null {
  if (!isRecord(value)) return null;
  const id = value.id ?? value.workerId ?? value.locationId ?? value.supplierId ?? value.customerId ?? value.employeeId;
  return typeof id === "string" || typeof id === "number" ? id : null;
}

function pathEntityId(pathname: string): string | number | null {
  const segment = pathname
    .split("/")
    .reverse()
    .find((part) => /^\d+$/.test(part));
  return segment ? Number(segment) : null;
}

function extractPayload(payload: unknown, rule: ReferenceMutationRule): unknown {
  if (!isRecord(payload)) return payload;
  for (const key of rule.payloadKeys) {
    const candidate = payload[key];
    if (candidate !== undefined) return candidate;
  }
  return payload;
}

function sortReferenceRows(rows: unknown[]): unknown[] {
  const copy = [...rows];
  const label = (value: unknown) => {
    if (!isRecord(value)) return "";
    return String(value.fullName ?? value.legalName ?? value.name ?? value.displayName ?? value.code ?? "");
  };
  copy.sort((left, right) => label(left).localeCompare(label(right), undefined, { numeric: true }));
  return copy;
}

export interface ReferenceListMutation {
  method: string;
  entity: unknown;
  id: string | number | null;
}

export function updateReferenceListPayload(existing: unknown, mutation: ReferenceListMutation): unknown {
  const updateRows = (rows: unknown[]): unknown[] => {
    const targetId = mutation.id ?? entityId(mutation.entity);
    if (mutation.method === "DELETE") {
      if (targetId === null) return rows;
      return rows.filter((row) => entityId(row) !== targetId);
    }

    if (!isRecord(mutation.entity)) return rows;
    const incomingId = entityId(mutation.entity);
    if (incomingId === null) return rows;
    const index = rows.findIndex((row) => entityId(row) === incomingId);
    if (index >= 0) {
      const next = [...rows];
      const current = next[index];
      next[index] = isRecord(current) ? { ...current, ...mutation.entity } : mutation.entity;
      return next;
    }
    return sortReferenceRows([...rows, mutation.entity]);
  };

  if (Array.isArray(existing)) return updateRows(existing);
  if (!isRecord(existing)) return existing;

  for (const key of ["data", "items", "rows", "results"] as const) {
    if (!Array.isArray(existing[key])) continue;
    const before = existing[key] as unknown[];
    const after = updateRows(before);
    const delta = after.length - before.length;
    return {
      ...existing,
      [key]: after,
      ...(typeof existing.total === "number" && delta !== 0 ? { total: Math.max(0, existing.total + delta) } : {}),
    };
  }
  return existing;
}

function matchesReferenceQuery(queryPath: string, queryKey: readonly unknown[]): boolean {
  return queryPathname(queryKey) === queryPath;
}

async function refreshProfiledListQueries(options: { client: QueryClient; pathname: string }): Promise<boolean> {
  const rule = PROFILED_LIST_INVALIDATION_RULES.find((candidate) => candidate.path.test(options.pathname));
  if (!rule) return false;

  await options.client.invalidateQueries({
    predicate: (query) => queryPathname(query.queryKey) === rule.queryPath,
    refetchType: "active",
  });
  return true;
}

async function refreshSpProfitReportQueries(options: { client: QueryClient; pathname: string }): Promise<boolean> {
  if (!/^\/api\/vouchers(?:\/.*)?$/.test(options.pathname)) return false;

  // SP profit depends on posted voucher entries. Refresh every cached date-range
  // variant after a successful voucher mutation so Shared Charges and net profit
  // cannot remain stale when a Journal is created, edited, or deleted.
  await options.client.invalidateQueries({
    predicate: (query) => queryPathname(query.queryKey) === "/api/sp/report/profit",
    refetchType: "all",
  });
  return true;
}

async function refreshStockTransferEditorQueries(options: {
  client: QueryClient;
  method: string;
  pathname: string;
  response: Response;
}): Promise<boolean> {
  if (!/^\/api\/stock-transfers\/\d+$/.test(options.pathname) || !["PUT", "PATCH"].includes(options.method)) {
    return false;
  }

  const payload = await options.response
    .clone()
    .json()
    .catch(() => null);
  if (!isRecord(payload)) return false;

  const transfer = isRecord(payload.transfer) ? payload.transfer : null;
  const lifecycle = isRecord(payload.lifecycle) ? payload.lifecycle : null;
  const voucherId = Number(transfer?.voucherId ?? lifecycle?.voucherId ?? payload.voucherId);
  if (!Number.isInteger(voucherId) || voucherId <= 0) return false;

  // The stock-transfer editor keeps form state locally, while both Normal View and
  // Transfer Order share these detail caches. Resetting them after a successful save
  // makes active editors refetch immediately and leaves inactive queries empty, so a
  // later mount must fetch instead of reusing the pre-save narration/items snapshot.
  await Promise.all([
    options.client.resetQueries({ queryKey: [API.stockTransfers.root.path, voucherId], exact: true }),
    options.client.resetQueries({ queryKey: [API.vouchers.root.path, voucherId], exact: true }),
  ]);
  return true;
}

export async function applyReferenceMutationResponse(options: {
  client: QueryClient;
  method: string;
  pathname: string;
  response: Response;
}): Promise<boolean> {
  const method = options.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method) || !options.response.ok) return false;

  const pathname = options.pathname.split("?", 1)[0].replace(/\/+$/, "") || "/";
  const [refreshedSpProfit, refreshedProfiledList] = await Promise.all([
    refreshSpProfitReportQueries({ client: options.client, pathname }),
    refreshProfiledListQueries({ client: options.client, pathname }),
  ]);
  if (await refreshStockTransferEditorQueries({ ...options, method, pathname })) return true;

  const rule = REFERENCE_MUTATION_RULES.find((candidate) => candidate.path.test(pathname));
  if (!rule) return refreshedSpProfit || refreshedProfiledList;

  const rawPayload =
    options.response.status === 204
      ? null
      : await options.response
          .clone()
          .json()
          .catch(() => null);
  const payload = extractPayload(rawPayload, rule);

  if (rule.kind === "object") {
    if (!isRecord(payload)) return false;
    options.client.setQueriesData(
      { predicate: (query) => matchesReferenceQuery(rule.queryPath, query.queryKey) },
      (existing) => (isRecord(existing) ? { ...existing, ...payload } : payload)
    );
    return true;
  }

  const mutation: ReferenceListMutation = {
    method,
    entity: payload,
    id: entityId(payload) ?? pathEntityId(pathname),
  };
  options.client.setQueriesData(
    { predicate: (query) => matchesReferenceQuery(rule.queryPath, query.queryKey) },
    (existing) => updateReferenceListPayload(existing, mutation)
  );

  return true;
}
