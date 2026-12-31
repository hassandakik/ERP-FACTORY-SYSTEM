import { pendingReports } from "./reportQueue";
import { canonical } from "hmd-system-connector/security";
import type { HmdAccountPeriodReportConfig } from "./accountPeriodReportBinding";
import type { PhysicalEvidence } from "./modulePhysical";
import { allowErpFeatures } from "./isolatedErpReads";
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient } from "pg";
import type { Request, Response } from "express";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { ClientDefinition, SecurityTransaction, SecurityStore } from "hmd-system-connector/security";
import { createIsolatedMcpHost } from "hmd-system-connector/mcp";
import { createNodeMcpHandler } from "hmd-system-connector/mcp/node-http";
import { createNodeMcpWire, digestFileBytes } from "hmd-system-connector/mcp/node-wire";
import { createIsolatedFileVault, type AttachmentInput } from "hmd-system-connector/mcp/isolated-files";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { isolatedIdentity, type IsolatedGrant } from "./isolatedIdentity";
import { isolatedBrowser, personalSession } from "./isolatedBrowser";
import { isolatedRegistry, selectedRules } from "./isolatedRegistry";
import { isolatedPolicy } from "./isolatedPolicy";
import { CONNECTOR_VERSION } from "./connectorVersion";

export interface IsolatedHostConfig {
  environment: "isolated";
  productionEnabled: false;
  issuer: string;
  clients: readonly ClientDefinition[];
  grants: readonly IsolatedGrant[];
  physicalEvidence?: PhysicalEvidence;
  accountPeriod?: HmdAccountPeriodReportConfig;

  enabled: () => boolean;
}

export function isolatedDatabase() {
  if (process.env.NODE_ENV !== "test" || !process.env.DATABASE_URL) throw Error("Isolated test database required");
  const db = new URL(process.env.DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(db.protocol) ||
    !["127.0.0.1", "[::1]", "localhost"].includes(db.hostname) ||
    db.search ||
    db.hash ||
    !/^\/(?:hmd_|erp_test|erp_wallet_test)[a-zA-Z0-9_]*$/.test(db.pathname)
  )
    throw Error("Isolated loopback test database required");
  return db.toString();
}

// Construct only after ERP session middleware and before any body parser.
// Never mounts a route or opens a listener. The PostgreSQL schema is installed
// separately by the disposable database harness.
function hostRuntime(config: IsolatedHostConfig) {
  if (config.environment !== "isolated" || config.productionEnabled !== false || typeof config.enabled !== "function")
    throw Error("Production disabled");
  const issuer = config.issuer,
    crypto = createNodeSecurityCrypto(),
    clock = { now: Date.now };
  const database = isolatedDatabase();
  const pool = new Pool({ connectionString: database, max: 6, connectionTimeoutMillis: 5000 });
  const pgStore = createPostgresSecurityStore<PoolClient>(pool);
  const current = new AsyncLocalStorage<SecurityTransaction<PoolClient>>();
  const store: SecurityStore<PoolClient> = {
    transaction: (work) =>
      pgStore.transaction((tx) => current.run(tx, () => runWithPinnedDbClient(tx.context, () => work(tx)))),
  };
  const isEnabled = config.enabled;
  const identity = isolatedIdentity(config.grants, () => process.env.NODE_ENV === "test" && isEnabled() === true);
  const browser = isolatedBrowser(store, crypto, identity, (req) => req.headers.origin === issuer);

  return { identity, clock, current, crypto, pool, browser, issuer, store, isEnabled };
}
type Runtime = ReturnType<typeof hostRuntime>;
function purchaseVault({ crypto, clock, identity, current }: Runtime, config: IsolatedHostConfig) {
  const rules = selectedRules(config.grants);
  const vault = createIsolatedFileVault({
    crypto,
    clock,
    digestBytes: digestFileBytes,
    async authorize(actor, companyId) {
      const tx = current.getStore();
      if (!tx) return false;
      const enrollment = await tx.get("enrollment", actor.employeeId);
      if (enrollment?.enabled !== true) return false;
      const access = await identity.resolve(tx.context, actor.employeeId, companyId);
      if (!access || access.hidden.length || access.locationId !== null) return false;
      return authorizeImport(tx, access);
    },
  });
  async function authorizeImport(
    tx: SecurityTransaction<PoolClient>,
    access: NonNullable<Awaited<ReturnType<typeof identity.resolve>>>
  ) {
    const key = access.companyType === "properties" ? "phase6.purchase.linked.preview" : "phase6.purchase.preview";
    const purchase =
      ["properties", "erp"].includes(access.companyType) &&
      access.grant.operations.includes(key) &&
      (await allowErpFeatures(tx.context, access, rules.get(key)?.features ?? []));
    return (
      purchase &&
      !access.viewOnly &&
      access.can("erp.purchase_orders", "view") &&
      access.can("erp.purchase_orders", "import")
    );
  }
  return vault;
}
function fileAccess(
  { issuer, store, identity, current, crypto }: Runtime,
  registry: ReturnType<typeof isolatedRegistry>,
  policy: ReturnType<typeof isolatedPolicy>
) {
  async function file<T>(req: Request, companyId: number, work: (actor: { employeeId: string }) => Promise<T>) {
    const row = await personalSession(req);
    if (
      !row.userId ||
      req.method !== "POST" ||
      req.headers.origin !== issuer ||
      !row.csrfToken ||
      row.csrfToken !== req.headers["x-csrf-token"] ||
      row.currentCompanyId !== companyId
    )
      throw Error("File access denied");
    const employeeId = row.userId;
    return store.transaction(async (tx) => {
      const result = await work({ employeeId });
      await tx.audit({ event: "browser_file", outcome: "allowed", at: Date.now(), actorId: employeeId, companyId });
      return result;
    });
  }
  const report = (req: Request, companyId: number, id: string) =>
    file(req, companyId, ({ employeeId }) =>
      registry.reports.retrieve(id, employeeId, companyId, async (actor, intent) => {
        const tx = current.getStore();
        if (!tx) return false;
        const enrollment = await tx.get("enrollment", employeeId);
        const person = await identity.readEmployee(tx.context, employeeId);
        if (!enrollment?.enabled || enrollment.epoch !== actor.enrollmentEpoch || person?.authEpoch !== actor.authEpoch)
          return false;
        const index = crypto.sha256(canonical({ employeeId, companyId, key: intent.idempotencyKey }));
        const committed = await tx.get("idempotency", index);
        return (
          committed?.receiptId === id &&
          committed.fingerprint === crypto.sha256(canonical({ employeeId, intent })) &&
          (await policy.allowOperation(tx.context, actor, intent))
        );
      })
    );
  const queue = (req: Request, companyId: number, mine: boolean, cursor?: string) =>
    file(req, companyId, async ({ employeeId }) => {
      const tx = current.getStore();
      const access = tx && (await identity.resolve(tx.context, employeeId, companyId));
      if (!tx || !access || (!mine && !access.grant.approve)) throw Error("Queue denied");
      return pendingReports(tx.context, companyId, employeeId, { policy, identity, mine, cursor });
    });
  return { report, file, queue };
}
export function createIsolatedHmdHost(config: IsolatedHostConfig) {
  const runtime = hostRuntime(config);
  const { identity, clock, current, crypto, pool, browser, issuer, isEnabled, store } = runtime;
  const vault = purchaseVault(runtime, config);
  const registry = isolatedRegistry(config.grants, crypto, vault, config.physicalEvidence, config.accountPeriod);
  const policy = isolatedPolicy(identity, registry, crypto, () => current.getStore());
  const host = createIsolatedMcpHost<PoolClient>({
    environment: "isolated",
    issuer,
    version: CONNECTOR_VERSION,
    tools: registry.tools,
    wire: createNodeMcpWire(),
    security: {
      environment: "isolated",
      resource: issuer + "/mcp",
      store,
      crypto,
      clock,
      clients: config.clients,
      identity: {
        getEmployee: identity.readEmployee,
        isConnectorEnabled: () => isEnabled() === true,
        verifyBrowserProof: browser.verifyBrowserProof,
      },
      policy,
      operations: [],
      allowSelfApproval: false,
    },
    browserFactory: () => browser.consent,
  });
  const { report, file, queue } = fileAccess(runtime, registry, policy);
  const mcp = createNodeMcpHandler<Request, Response>(host, { resolveBrowserContext: browser.context });
  async function handler(req: Request, res: Response, next?: () => void) {
    const inbox = /^\/hmd\/reports\/([1-9]\d{0,9})\/(pending|mine)(?:\/([a-f0-9]{64}))?$/.exec(req.url);
    if (inbox) {
      res.set("Cache-Control", "private, no-store");
      try {
        res.json(await queue(req, Number(inbox[1]), inbox[2] === "mine", inbox[3]));
      } catch {
        res.sendStatus(403);
      }
      return;
    }
    const route = /^\/hmd\/reports\/([1-9]\d{0,9})\/([a-f0-9-]{36})$/.exec(req.url);
    if (!route) return mcp(req, res, next);
    res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
    try {
      const { ref, bytes } = await report(req, Number(route[1]), route[2]);
      res.attachment(ref.name).type(ref.mediaType).send(Buffer.from(bytes));
    } catch {
      res.sendStatus(403);
    }
  }
  return Object.freeze({
    productionEnabled: false,
    toolCount: host.toolCount,
    handler,
    administration: browser.administration(host.admin),
    upload: (req: Request, companyId: number, input: AttachmentInput) =>
      file(req, companyId, (actor) => vault.put(actor, companyId, input)),
    download: (req: Request, companyId: number, id: string) =>
      file(req, companyId, (actor) => vault.get(actor, companyId, id)),
    remove: (req: Request, companyId: number, id: string) =>
      file(req, companyId, (actor) => vault.remove(actor, companyId, id)),
    close: () => {
      registry.reports.clear();
      return pool.end();
    },
  });
}
