/**
 * The last few requests the server refused, kept so an error message on screen
 * can be explained: which request failed, the server's own reason, the records
 * it named and the identifying values the user sent (bale ref, barcode,
 * voucher number). Filled by the app's fetch wrapper (lib/clientObservability),
 * so it covers every screen. Nothing is stored or sent anywhere.
 */
import { API } from "@/lib/api/endpoints";
import { API_PATH_PREFIX } from "@/lib/api/offlineEndpoints";
import { readErrorFacts, type ErrorFact, type ErrorFactKey } from "@shared/errorFacts";
import { localizeApiErrorMessage } from "@shared/i18n/serverMessages";
import { isRecord } from "@shared/typeGuards";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";

export interface RecentApiError {
  at: number;
  method: string;
  path: string;
  status: number;
  /** The server's reason, in the user's language when it has a translation. */
  message: string;
  code?: string;
  facts: ErrorFact[];
  submitted: ErrorFact[];
  requestId?: string;
}

const LIMIT = 10;
/** A message that repeats the server's text may be shown this long after the refusal. */
const SAME_TEXT_MS = 60_000;
/** A message with its own text is matched only to a refusal just before it. */
const JUST_BEFORE_MS = 1_500;
/** The refusal's body can finish reading just after the message appears. */
const READ_LATENCY_MS = 1_000;

/** Body fields that identify a record. Everything else, passwords included, is ignored. */
const SUBMITTED_FIELDS: Readonly<Record<string, ErrorFactKey>> = {
  articleCode: "article",
  baleCode: "bale",
  baleReference: "bale",
  barcode: "barcode",
  batchCode: "batch",
  code: "code",
  containerNumber: "container",
  invoiceNumber: "invoice",
  name: "name",
  newBaleReference: "bale",
  orderNumber: "orderNumber",
  poNumber: "orderNumber",
  productName: "item",
  referenceNumber: "bale",
  scanCode: "bale",
  voucherDate: "date",
  voucherNumber: "voucher",
};

let errors: readonly RecentApiError[] = [];
const listeners = new Set<() => void>();
/** Goes up at every company change, so a reply to the previous company's request can be told apart. */
let workspace = 0;

function publish(next: readonly RecentApiError[]) {
  errors = next;
  listeners.forEach((listener) => listener());
}

export function subscribeRecentApiErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getRecentApiErrors = (): readonly RecentApiError[] => errors;

/** Read before a request is sent, and handed back with its reply. */
export const errorWorkspace = (): number => workspace;

export function clearRecentApiErrors(): void {
  workspace += 1;
  if (errors.length > 0) publish([]);
}

export function submittedFacts(body: unknown): ErrorFact[] {
  if (typeof body !== "string") return [];
  let sent: unknown;
  try {
    sent = JSON.parse(body);
  } catch {
    return [];
  }
  if (!isRecord(sent)) return [];
  return Object.entries(SUBMITTED_FIELDS).flatMap(([field, key]) => {
    const value = sent[field];
    const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
    return text ? [{ key, value: text.slice(0, 120) }] : [];
  });
}

async function readBody(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return isRecord(body) ? body : {};
  } catch {
    return {}; // Not JSON, for example a proxy's error page.
  }
}

/** Remember a refused request. `response` must be a clone: its body is read here. */
export async function rememberApiError(
  response: Response,
  request: { method: string; path: string; body?: unknown },
  sentFrom = workspace
): Promise<void> {
  const at = Date.now();
  const body = await readBody(response);
  if (sentFrom !== workspace) return;
  const message =
    localizeApiErrorMessage(body, getInterfaceLanguage()) ?? (typeof body.error === "string" ? body.error : "");
  const entry: RecentApiError = {
    at,
    method: request.method.toUpperCase(),
    path: request.path,
    status: response.status,
    message: message.trim(),
    code: typeof body.code === "string" ? body.code : undefined,
    facts: readErrorFacts(body.facts),
    submitted: submittedFacts(request.body),
    requestId: response.headers.get("X-Request-Id") ?? undefined,
  };
  publish([entry, ...errors].slice(0, LIMIT));
}

/** Called for every response the app receives; keeps the refused API ones. */
export function rememberRefusedResponse(
  response: Response,
  path: string | undefined,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  sentFrom: number
): void {
  // The sign-in check answers 401 to every visitor who is not signed in.
  if (response.ok || !path?.startsWith(API_PATH_PREFIX) || path === API.auth.me.path) return;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  void rememberApiError(response.clone(), { method, path, body: init?.body }, sentFrom);
}

/** The refused request behind a message shown at `shownAt`, if one can be told. */
export function findApiError(
  candidates: readonly RecentApiError[],
  text: string,
  shownAt: number
): RecentApiError | undefined {
  const before = candidates.filter((error) => error.at <= shownAt + READ_LATENCY_MS && error.status !== 401);
  const sameText = before.find(
    (error) => error.message.length > 3 && text.includes(error.message) && shownAt - error.at <= SAME_TEXT_MS
  );
  if (sameText) return sameText;
  const justBefore = before.filter((error) => shownAt - error.at <= JUST_BEFORE_MS);
  return justBefore.find((error) => error.method !== "GET") ?? justBefore[0];
}

if (typeof window !== "undefined") {
  // Another company's records must not show up in this one's messages.
  window.addEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, clearRecentApiErrors);
}
