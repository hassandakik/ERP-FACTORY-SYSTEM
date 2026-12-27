/**
 * Sends an action the AI worker or chat was allowed to take to this server's
 * own API, as the signed-in user. The normal route's permission, company,
 * validation and audit rules therefore all apply; nothing is written directly.
 *
 * The request carries the user's session cookie, so it also carries that
 * session's CSRF token, and the company the work was started in: if the user
 * has since opened another company, the company guard refuses the write.
 */
import type { Request } from "express";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatServerMessage, localizeApiErrorMessage } from "@shared/i18n/serverMessages";
import { isRecord } from "@shared/typeGuards";
import {
  EXPECTED_COMPANY_ID_HEADER,
  EXPECTED_COMPANY_REVISION_HEADER,
  LEGACY_COMPANY_REVISION,
} from "../../security/companyMutationScope";

/** How long one action may take before it is abandoned. */
const ERP_REQUEST_TIMEOUT_MS = 60_000;

export interface ErpRequest {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: `/api/${string}`;
  body?: Record<string, unknown>;
}

/** `uncertain`: no answer arrived, so the action may or may not have been saved. */
export type ErpAnswer = { ok: true; data: unknown } | { ok: false; error: string; uncertain?: boolean };

function sessionHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Cookie: req.headers.cookie || "" };
  const { csrfToken, currentCompanyId, companyRevision } = req.session;
  if (typeof csrfToken === "string" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
  if (currentCompanyId) {
    headers[EXPECTED_COMPANY_ID_HEADER] = String(currentCompanyId);
    headers[EXPECTED_COMPANY_REVISION_HEADER] = companyRevision ?? LEGACY_COMPANY_REVISION;
  }
  return headers;
}

export function fetchErp(req: Request, request: ErpRequest): Promise<Response> {
  return fetch(`http://localhost:${process.env.PORT || 5000}${request.path}`, {
    method: request.method,
    signal: AbortSignal.timeout(ERP_REQUEST_TIMEOUT_MS),
    headers: sessionHeaders(req),
    body: request.body ? JSON.stringify(request.body) : undefined,
  });
}

export async function sendErpRequest(
  req: Request,
  request: ErpRequest,
  language: ApplicationLanguage
): Promise<ErpAnswer> {
  let response: Response;
  let text: string;
  try {
    response = await fetchErp(req, request);
    text = await response.text();
  } catch {
    return {
      ok: false,
      uncertain: request.method !== "GET",
      error: formatServerMessage("AI_WORKER_ERP_NO_ANSWER", language),
    };
  }
  const data = parseBody(text);
  if (response.ok) return { ok: true, data };
  const message = isRecord(data) ? localizeApiErrorMessage(data, language) : null;
  return {
    ok: false,
    error: message ?? formatServerMessage("AI_WORKER_REFUSED", language, { status: response.status }),
    uncertain: response.status >= 500 && request.method !== "GET",
  };
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
