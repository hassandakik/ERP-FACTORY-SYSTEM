import { getErrorDetails } from "@shared/errorUtils";
import { queryClient, apiRequest } from "./queryClient";
import { OFFLINE_MODE_ENABLED } from "./featureFlags";
import { isKnownOffline } from "./offline/connectivityState";
import { offlineWritesBlocked } from "./offline/coldStartState";
import {
  attachAccountingRequestIdentity,
  hasPendingAccountingIdentity,
  releaseAccountingRequestIdentity,
} from "./accountingRequestIdentity";
import { isUnsafeFactoryLoadingScanRequest, purgeUnsafeFactoryLoadingScans } from "./factoryOfflineQueueSafety";
import { isCustomerOrderBaleScanPatch, mergeCustomerOrderBaleScanPatch } from "./customerOrderBaleScanPatch";
import { confirmAction } from "@/components/ConfirmHost";
import {
  forgetHistoricalReplayPreparation,
  freezeHistoricalReplayApplyRequest,
  historicalReplayTokenFromRequest,
  isHistoricalReplayPrepareRequest,
  rememberHistoricalReplayPreparation,
} from "./historicalReplayPreparedRequest";
import {
  buildPostOffloadImpactConfirmation,
  jsonResponseFrom,
  type AppMode,
  type PostOffloadImpactPreviewResponse,
  type PostOffloadReconciliationResponse,
  type RequestDelegate,
} from "./factoryApiHelpers";
import { API } from "@/lib/api/endpoints";
import { clientLog } from "@/lib/clientLog";
import { panelsText } from "@/i18n/catalog/panels";
export type { AppMode } from "./factoryApiHelpers";

const FACTORY_PREFIX = "/api/factory/";
const POST_OFFLOAD_CREATE_PATH = /^\/api\/factory\/containers\/\d+\/post-offload-charges(?:\?.*)?$/;
const POST_OFFLOAD_MUTATION_PATH =
  /^\/api\/factory\/containers\/\d+\/post-offload-charges(?:\/\d+(?:\/legacy-rebuild)?)?(?:\?.*)?$/;
const CUSTOMER_ORDER_BALE_SCAN_PATH = /^\/api\/factory\/customer-orders\/(\d+)\/bales(?:\?.*)?$/;
const ALLOWED_SHARED_PREFIXES = [
  API.locations.list.path,
  "/api/barcode",
  "/api/auth",
  "/api/company",
  "/api/lookup",
  "/api/chat",
  "/api/bale-transfers",
  "/api/accounts",
  API.ledgerAccounts.list.path,
  API.bankAccounts.list.path,
  API.vouchers.root.path,
  "/api/voucher-detail",
  API.stockItems.list.path,
  API.stockGroups.list.path,
  "/api/stock-adjustments",
  API.stockTransfers.root.path,
  "/api/stock-transfer-import",
  API.containers.list.path,
  API.suppliers.list.path,
  API.customers.list.path,
  API.employees.list.path,
  "/api/employee-groups",
  "/api/worker-groups",
  "/api/stats",
  "/api/financial",
  "/api/reports",
  "/api/dashboard",
  API.companies.list.path,
  "/api/payroll",
  "/api/company-settings",
  "/api/bale-label-prints",
  "/api/deleted-items",
  "/api/orphaned-records",
  "/api/stock-group-archives",
  "/api/admin",
  "/api/whatsapp",
  "/api/my-erp-pages",
];

// Remove stale loading-scan POSTs before factory screens mount and the offline
// banner has a chance to replay them. These mutations are not safe to defer.
purgeUnsafeFactoryLoadingScans();

function isAllowedFactoryPath(url: string): boolean {
  if (url.startsWith(FACTORY_PREFIX)) return true;
  return ALLOWED_SHARED_PREFIXES.some((p) => url.startsWith(p));
}

async function attachPostOffloadImpactPreview(
  delegate: RequestDelegate,
  method: string,
  url: string,
  data: unknown
): Promise<unknown> {
  if (method.toUpperCase() !== "POST" || !POST_OFFLOAD_CREATE_PATH.test(url)) return data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;

  const existing = data as Record<string, unknown>;
  if (existing.impactPreviewVersion === 1 && existing.impactPreviewToken) return data;

  const pathWithoutQuery = url.split("?")[0];
  const previewResponse = await delegate("POST", `${pathWithoutQuery}/preview`, data);
  if (!previewResponse.ok) {
    const payload = await previewResponse.json().catch(() => null);
    const error = Object.assign(new Error(payload?.message || panelsText("panels.offloadCostPreviewFailed")), {
      status: previewResponse.status,
    });
    throw error;
  }

  const prepared = (await previewResponse.json()) as PostOffloadImpactPreviewResponse;
  if (!prepared?.confirmationToken || !prepared?.preview) {
    throw new Error("Post-offload impact preview returned an incomplete response.");
  }

  const confirmed =
    typeof window === "undefined" ||
    (await confirmAction({
      title: panelsText("panels.reviewPostOffloadCost"),
      description: buildPostOffloadImpactConfirmation(prepared.preview),
    }));
  if (!confirmed) {
    const cancelled: Error & { _handledGlobally?: boolean } = new Error("Post-offload charge save cancelled.");
    cancelled.name = "UserCancelled";
    cancelled._handledGlobally = true;
    throw cancelled;
  }

  return {
    ...existing,
    impactPreviewVersion: 1,
    impactPreviewToken: prepared.confirmationToken,
  };
}

async function invalidatePostOffloadReconciliationQueries(
  method: string,
  url: string,
  response: Response
): Promise<void> {
  const normalizedMethod = method.toUpperCase();
  if (
    !response.ok ||
    !["POST", "PATCH", "DELETE"].includes(normalizedMethod) ||
    !POST_OFFLOAD_MUTATION_PATH.test(url)
  ) {
    return;
  }

  const payload = (await response
    .clone()
    .json()
    .catch(() => null)) as PostOffloadReconciliationResponse | null;
  const rawQueryKeys = payload?.postOffloadReconciliation?.reports?.queryKeys;
  if (!Array.isArray(rawQueryKeys)) return;

  const queryKeys = [...new Set(rawQueryKeys.filter((value): value is string => typeof value === "string"))];
  await Promise.all(
    queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey: [queryKey], refetchType: "active" }))
  );
}

/**
 * The single-bale endpoint returns a tiny patch instead of re-sending the full
 * order. Rehydrate the existing legacy response shape from TanStack Query cache
 * so both ERP and Factory loading screens can keep their current success flow.
 * A cache-miss fallback performs one full GET; normal scans stay patch-only.
 */
async function hydrateCompactBaleScanResponse(
  delegate: RequestDelegate,
  method: string,
  url: string,
  response: Response
): Promise<Response> {
  if (!response.ok || method.toUpperCase() !== "POST") return response;
  const match = url.match(CUSTOMER_ORDER_BALE_SCAN_PATH);
  if (!match) return response;

  const payload = await response
    .clone()
    .json()
    .catch(() => null);
  if (!isCustomerOrderBaleScanPatch(payload)) return response;

  const orderId = Number(match[1]);
  const queryKey = [API.factory.customerOrders.path, orderId] as const;
  let current = queryClient.getQueryData(queryKey);

  if (!current) {
    try {
      const fullResponse = await delegate(
        "GET",
        `/api/factory/customer-orders/${orderId}?continuationFromOrderId=${orderId}`
      );
      if (fullResponse.ok) current = await fullResponse.json();
    } catch {
      // The scan has already committed. Fall back to the compact order seed
      // rather than turning a successful scan into a false client-side failure.
    }
  }

  const merged = mergeCustomerOrderBaleScanPatch(current, payload);
  queryClient.setQueryData(queryKey, merged);
  return jsonResponseFrom(response, merged);
}

/**
 * Shared replay guard for both ERP and Factory app modes. The UI may pass current
 * checkbox state, but a token-backed apply is rebuilt from the server-prepared
 * frozen state before it reaches apiRequest.
 */
async function requestWithPreparedReplayState(
  delegate: RequestDelegate,
  method: string,
  url: string,
  data?: unknown
): Promise<Response> {
  if (
    OFFLINE_MODE_ENABLED &&
    !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) &&
    (isKnownOffline() || offlineWritesBlocked())
  ) {
    // Local capture supplies its own sealed identity. Never persist the form
    // as part of a plaintext accounting request key while offline.
    if (hasPendingAccountingIdentity(method, url, data)) {
      throw new Error("An earlier save is unconfirmed. Reconnect and verify it before trying again.");
    }
    return delegate(method, url, data);
  }
  const prepareRequest = isHistoricalReplayPrepareRequest(method, url, data);
  const token = historicalReplayTokenFromRequest(method, url, data);
  let preparedData = freezeHistoricalReplayApplyRequest(method, url, data);
  preparedData = await attachPostOffloadImpactPreview(delegate, method, url, preparedData);
  const outboundData = attachAccountingRequestIdentity(method, url, preparedData);

  try {
    const response = await delegate(method, url, outboundData);
    releaseAccountingRequestIdentity(method, url, outboundData);
    if (prepareRequest && response.ok) {
      const payload = await response
        .clone()
        .json()
        .catch(() => null);
      rememberHistoricalReplayPreparation(payload);
    }
    await invalidatePostOffloadReconciliationQueries(method, url, response);
    return await hydrateCompactBaleScanResponse(delegate, method, url, response);
  } catch (error) {
    // OfflineQueued means the exact body (including clientRequestId) is persisted.
    // A 4xx is a definite rejection. Keep the identity only for network errors,
    // timeouts, and 5xx responses where the commit outcome may be uncertain.
    if (
      getErrorDetails(error).name === "OfflineQueued" ||
      (Number(getErrorDetails(error).status) >= 400 && Number(getErrorDetails(error).status) < 500)
    ) {
      releaseAccountingRequestIdentity(method, url, outboundData);
    }
    throw error;
  } finally {
    // A token apply is intentionally one-shot in the client. On any response or
    // network error, force a fresh Prepare rather than reusing potentially stale
    // review state. The server independently enforces one-time use transactionally.
    if (token) forgetHistoricalReplayPreparation(token);
  }
}

async function factoryApiRequestBase(method: string, url: string, data?: unknown): Promise<Response> {
  if (!isAllowedFactoryPath(url)) {
    const msg = `[factoryApi] BLOCKED: Factory mode attempted non-factory endpoint: ${method} ${url}`;
    clientLog.error(msg);
    if (import.meta.env.DEV) {
      throw new Error(msg);
    }
  }

  const unsafeLoadingScan = isUnsafeFactoryLoadingScanRequest(method, url);
  purgeUnsafeFactoryLoadingScans();

  try {
    return await apiRequest(method, url, data);
  } catch (error) {
    if (unsafeLoadingScan && getErrorDetails(error).name === "OfflineQueued") {
      purgeUnsafeFactoryLoadingScans();
      const onlineOnlyError = new Error(
        "Loading scans require an internet connection. Reconnect and scan this bale again; it was not queued."
      );
      onlineOnlyError.name = "OnlineRequired";
      throw onlineOnlyError;
    }
    throw error;
  } finally {
    // apiRequest may have just queued a network-failed loading scan. Remove it
    // immediately so reconnecting cannot allocate a stale or different bale.
    purgeUnsafeFactoryLoadingScans();
  }
}

export function factoryApiRequest(method: string, url: string, data?: unknown): Promise<Response> {
  return requestWithPreparedReplayState(factoryApiRequestBase, method, url, data);
}

export function getApiRequest(mode: AppMode): RequestDelegate {
  if (mode === "factory") return factoryApiRequest;
  return (method, url, data) => requestWithPreparedReplayState(apiRequest, method, url, data);
}
