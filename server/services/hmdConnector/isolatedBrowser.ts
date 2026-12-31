import type { Request } from "express";
import type { SessionData } from "express-session";
import type { PoolClient } from "pg";
import {
  canonical,
  type ApprovalDecision,
  type BrowserPurpose,
  type Json,
  type SecurityCrypto,
  type SecurityKernel,
  type SecurityStore,
} from "hmd-system-connector/security";
import { createBrowserProofService } from "hmd-system-connector/security/browser-proof";
import { createIsolatedBrowserConsent, type BrowserSession } from "hmd-system-connector/mcp/browser-consent";
import type { isolatedIdentity } from "./isolatedIdentity";

type BrowserIdentity = Pick<ReturnType<typeof isolatedIdentity>, "readEmployee">;
/** Whether the page that sent this confirmation belongs to the ERP. */
export type OriginCheck = (req: Request, purpose: BrowserPurpose) => boolean;

function deny(): never {
  throw Error("Personal ERP session and confirmation required");
}

export function personalSession(request: Request): Promise<SessionData> {
  const sid = request.sessionID,
    user = request.session?.userId;
  if (!sid || !user || !request.sessionStore || request.session.id !== sid) deny();
  return new Promise((resolve, reject) =>
    request.sessionStore.get(sid, (err, row) => {
      const expires = row?.cookie?.expires;
      if (
        err ||
        !row ||
        row.userId !== user ||
        !personalLoginMatches(row, request) ||
        !expires ||
        !(new Date(expires).getTime() > Date.now()) ||
        (row.factoryAdminOverrideUntil ?? 0) > Date.now()
      ) {
        reject(Error("Invalid ERP session"));
        return;
      }
      resolve(row);
    })
  );
}

function personalLoginMatches(row: SessionData, request: Request) {
  return (
    row.hmdPersonalLogin === row.userId &&
    !!row.loginAt &&
    !!row.csrfToken &&
    row.csrfToken === request.session.csrfToken
  );
}
function browserProofs(
  store: SecurityStore<PoolClient>,
  crypto: SecurityCrypto,
  identity: BrowserIdentity,
  allowsOrigin: OriginCheck
) {
  const clock = { now: Date.now };
  const contexts = new WeakMap<object, Request>();
  const confirmations = new WeakMap<
    object,
    { req: Request; purpose: BrowserPurpose; digest: string; session: Omit<BrowserSession, "active"> }
  >();
  const reviewed = new Map<string, { fingerprint: string; expires: number }>();
  function context(req: Request) {
    const id = {};
    contexts.set(id, req);
    return id;
  }
  async function live(client: PoolClient, req: Request): Promise<BrowserSession> {
    const row = await personalSession(req);
    const person = await identity.readEmployee(client, row.userId ?? "");
    if (!person) deny();
    return {
      ...person,
      active: true,
      sessionBinding: crypto.sha256(canonical([req.sessionID, row.loginAt, row.csrfToken])),
    };
  }
  function read(req: Request) {
    return store.transaction((tx) => live(tx.context, req));
  }
  function token(req: Request, purpose: BrowserPurpose, binding: Json, session: Omit<BrowserSession, "active">) {
    if (req.method !== "POST" || !allowsOrigin(req, purpose)) deny();
    const id = {};
    confirmations.set(id, { req, purpose, digest: crypto.sha256(canonical(binding)), session });
    return id;
  }
  const proofs = createBrowserProofService({
    store,
    crypto,
    clock,
    host: {
      readEmployee: identity.readEmployee,
      async verifyHumanIntent(client, value, purpose, digest) {
        if (!value || typeof value !== "object") return null;
        const item = confirmations.get(value);
        confirmations.delete(value);
        if (!item || item.purpose !== purpose || !crypto.equal(item.digest, digest)) return null;
        const now = await live(client, item.req);
        return now.employeeId === item.session.employeeId &&
          now.authEpoch === item.session.authEpoch &&
          crypto.equal(now.sessionBinding, item.session.sessionBinding)
          ? now
          : null;
      },
    },
  });
  function request(value: unknown) {
    if (!value || typeof value !== "object") deny();
    return contexts.get(value) ?? deny();
  }
  return { clock, context, request, proofs, token, read, reviewed };
}
export function isolatedBrowser(
  store: SecurityStore<PoolClient>,
  crypto: SecurityCrypto,
  identity: BrowserIdentity,
  allowsOrigin: OriginCheck
) {
  const { clock, context, request, proofs, token, read, reviewed } = browserProofs(
    store,
    crypto,
    identity,
    allowsOrigin
  );
  const consent = createIsolatedBrowserConsent({
    clock,
    crypto,
    readSession: (value) => read(request(value)),
    issueProof(value, authorization, decision) {
      // The consent port consumed the single-use CSRF challenge for this session.
      const binding = { ...authorization };
      return proofs.issue(
        "oauth_consent",
        binding,
        token(request(value), "oauth_consent", binding, decision.verifiedSession)
      );
    },
  });
  async function confirmed(req: Request, purpose: BrowserPurpose, binding: Json) {
    const session = await read(req);
    const csrf = req.headers["x-csrf-token"];
    if (
      typeof csrf !== "string" ||
      !req.session.csrfToken ||
      !crypto.equal(crypto.sha256(csrf), crypto.sha256(req.session.csrfToken)) ||
      canonical(req.body) !== canonical(binding)
    )
      deny();
    return { session, proof: (await proofs.issue(purpose, binding, token(req, purpose, binding, session))).proof };
  }
  function enrollment(admin: Pick<SecurityKernel, "setEnrollment">) {
    return Object.freeze({
      async setEnrollment(req: Request, employeeId: string, enabled: boolean) {
        const binding = { employeeId, enabled };
        return admin.setEnrollment(binding, (await confirmed(req, "enrollment_change", binding)).proof);
      },
    });
  }
  function administration(admin: Pick<SecurityKernel, "setEnrollment" | "reviewApproval" | "decideApproval">) {
    return Object.freeze({
      ...enrollment(admin),
      async review(req: Request, approvalId: string) {
        const { session, proof } = await confirmed(req, "approval_review", { approvalId });
        const result = await admin.reviewApproval(approvalId, proof);
        for (const [key, row] of reviewed) if (row.expires <= Date.now()) reviewed.delete(key);
        if (reviewed.size >= 512) deny();
        reviewed.set(session.sessionBinding + approvalId, {
          fingerprint: result.fingerprint,
          expires: Math.min(Date.now() + 300000, result.expiresAt),
        });
        return result;
      },
      async decide(req: Request, decision: ApprovalDecision) {
        const binding = { ...decision };
        const { session, proof } = await confirmed(req, "approval_decision", binding);
        const key = session.sessionBinding + binding.approvalId;
        const row = reviewed.get(key);
        if (!row || row.expires <= Date.now() || row.fingerprint !== binding.fingerprint) deny();
        reviewed.delete(key);
        return admin.decideApproval(binding, proof);
      },
    });
  }
  return { consent, context, enrollment, administration, verifyBrowserProof: proofs.consume };
}
