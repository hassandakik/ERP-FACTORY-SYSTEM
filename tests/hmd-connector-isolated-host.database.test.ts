import { createPilot, reviewPilot } from "../server/services/hmdConnector/isolatedRollout";
import { erpReadFixture } from "./helpers/hmdErpReadFixture";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import express from "express";
import session from "express-session";
import request from "supertest";
import { eq } from "drizzle-orm";
import { it, expect } from "vitest";
import { db } from "../server/db";
import {
  companies,
  users,
  locations,
  stockItems,
  draftPosSales,
  userCompanyRoles,
  factoryWorkers,
  factorySheetsSacks,
  userSecurityPermissions,
} from "@shared/schema";
import { factoryAttendanceToday } from "../server/services/factory/attendanceEditPolicy";
import { createIsolatedHmdHost, isolatedDatabase } from "../server/services/hmdConnector/isolatedHost";
import rules from "../server/services/hmdConnector/hmd-isolated-operation-policy.json";

const issuer = "https://erp.invalid",
  redirect = "https://client.invalid/callback";
const client = { type: "public" as const, clientId: "client-one", redirectUris: [redirect] };
const options = {
  issuer,
  clients: [client],
  environment: "isolated" as const,
  productionEnabled: false as const,
  enabled: () => true,
};
const admin = randomUUID(),
  employee = randomUUID();
const csrf = randomBytes(32).toString("hex");

it("assembles all reviewed descriptors and refuses arbitrary operations", async () => {
  const empty = createIsolatedHmdHost({ ...options, grants: [] });
  try {
    expect(empty.toolCount).toBe(0);
  } finally {
    await empty.close();
  }
  const available = rules.operations.filter(
    (row) => row.registration === "isolated" && row.resource !== "accounting.period_report"
  );
  const grant = { companyId: 1, employeeId: employee, operations: available.map((row) => row.id) };
  const host = createIsolatedHmdHost({ ...options, grants: [grant] });
  try {
    expect(host.toolCount).toBe(available.length + available.filter((r) => r.risk === "sensitive").length);
    for (const row of rules.operations.filter((r) => r.resource === "accounting.period_report"))
      expect(() => createIsolatedHmdHost({ ...options, grants: [{ ...grant, operations: [row.id] }] })).toThrow(
        "Missing reviewed ERP binding"
      );
    expect(() =>
      createIsolatedHmdHost({ ...options, grants: [{ ...grant, operations: ["phase6.purchase.post"] }] })
    ).toThrow("Missing preview");
    expect(host.productionEnabled).toBe(false);
    expect(() => createIsolatedHmdHost({ ...options, grants: [{ ...grant, operations: ["all"] }] })).toThrow();
  } finally {
    await host.close();
  }
});

it("enforces consent, PKCE, company revocation and separate human approval for POS deletion", async () => {
  isolatedDatabase();
  const [company] = await db
    .insert(companies)
    .values({ name: "Synthetic Factory", code: employee, companyType: "factory" })
    .returning();
  const companyId = company.id;
  await db
    .insert(users)
    .values(
      [admin, employee].map((id) => ({ id, username: id, password: randomBytes(32).toString("hex"), active: true }))
    );
  await db.insert(userCompanyRoles).values([admin, employee].map((userId) => ({ userId, companyId, role: "Admin" })));
  const [worker] = await db
    .insert(factoryWorkers)
    .values({ companyId, employeeCode: "synthetic", fullName: "Synthetic worker" })
    .returning();
  const [shop] = await db
    .insert(companies)
    .values({ name: "Synthetic shop", code: admin, companyType: "retail", baseCurrency: "USD" })
    .returning();
  const [location] = await db
    .insert(locations)
    .values({ companyId: shop.id, code: "Shop", name: "Synthetic" })
    .returning();
  const [item] = await db
    .insert(stockItems)
    .values({ companyId: shop.id, code: "Test", name: "Synthetic", uom: "EA" })
    .returning();
  await db
    .insert(userCompanyRoles)
    .values([admin, employee].map((userId) => ({ userId, companyId: shop.id, role: "Admin" })));
  const deletion = ["phase10.remaining.draft_delete.preview", "phase10.remaining.draft_delete.post"];
  let enabled = true;
  const erp = await erpReadFixture(employee, admin, companyId);
  const oldReportFlag = process.env.REPORT_BUILDER_ENABLED;
  process.env.REPORT_BUILDER_ENABLED = "true";
  const start = () =>
    createIsolatedHmdHost({
      ...options,
      enabled: () => enabled,
      grants: [
        ...erp.grants.map((g) => ({
          ...g,
          operations: [
            ...g.operations,
            "business.erp.accounts.create.preview",
            "business.erp.accounts.create.post",
            "phase11.report.hmd_report_history",
            "phase11.report.hmd_report_stock_items",
            "phase11.report.hmd_report_voucher_lines",
          ],
        })),
        { companyId: shop.id, employeeId: admin, operations: deletion, approve: true, manageEnrollment: true },
        {
          companyId: shop.id,
          employeeId: employee,
          operations: [...deletion, "phase10.remaining.draft_create", "phase10.remaining.pos_draft"],
        },
        { companyId, employeeId: admin, operations: [], manageEnrollment: true },
        {
          companyId,
          employeeId: employee,
          operations: ["phase9.factory.attendance_read", "phase9.factory.sacks_read", "phase10.remaining.company"],
        },
      ],
    });
  let host = start();
  let pilot: ReturnType<typeof createPilot> | undefined;
  const app = express();
  app.use(
    session({
      secret: randomBytes(32).toString("hex"),
      resave: false,
      saveUninitialized: false,
      cookie: { maxAge: 600000 },
    })
  );
  app.get("/fixture/:role", (req, res) => {
    const id = req.params.role === "admin" ? admin : employee;
    req.session.userId = id;
    req.session.currentCompanyId = erp.companyId;
    if (req.params.role !== "master") req.session.hmdPersonalLogin = id;
    req.session.loginAt = new Date().toISOString();
    req.session.csrfToken = csrf;
    res.sendStatus(204);
  });
  app.post("/enroll", express.json(), async (req, res) => {
    try {
      res.json(await host.administration.setEnrollment(req, employee, true));
    } catch {
      res.sendStatus(403);
    }
  });
  app.post("/review", express.json(), async (req, res) => {
    try {
      res.json(await host.administration.review(req, req.body.approvalId));
    } catch {
      res.sendStatus(403);
    }
  });
  app.post("/decide", express.json(), async (req, res) => {
    try {
      res.json(await host.administration.decide(req, req.body));
    } catch {
      res.sendStatus(403);
    }
  });
  app.use((req, res, next) => (pilot ?? host).handler(req, res, next));
  const staff = request.agent(app),
    owner = request.agent(app),
    master = request.agent(app);
  const headers = { Host: "erp.invalid", Origin: issuer };
  try {
    await owner.get("/fixture/admin").expect(204);
    await staff.get("/fixture/staff").expect(204);
    await master.get("/fixture/master").expect(204);
    const enrollment = { employeeId: employee, enabled: true };
    await owner.post("/enroll").set(headers).send(enrollment).expect(403);
    await owner.post("/enroll").set(headers).set("x-csrf-token", csrf).send(enrollment).expect(200);
    const verifier = "v".repeat(43),
      resource = issuer + "/mcp";
    const query = {
      client_id: client.clientId,
      redirect_uri: redirect,
      response_type: "code",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "synthetic-state",
      resource,
      scope: "hmd:access",
    };
    const bad = await master.get("/oauth/authorize").set(headers).query(query);
    expect(bad.status).toBeGreaterThanOrEqual(400);
    async function consent() {
      const page = await staff.get("/oauth/authorize").set(headers).query(query).expect(200);
      const field = (name: string) => page.text.match(new RegExp('name="' + name + '" value="([^"]+)"'))?.[1];
      const form = { consent_id: field("consent_id"), csrf: field("csrf"), decision: "approve" };
      const confirmed = await staff.post("/oauth/authorize").set(headers).type("form").send(form).expect(303);
      expect((await staff.post("/oauth/authorize").set(headers).type("form").send(form)).status).toBeGreaterThanOrEqual(
        400
      );
      const code = new URL(confirmed.headers.location).searchParams.get("code");
      const exchange = await staff
        .post("/oauth/token")
        .set(headers)
        .type("form")
        .send({
          grant_type: "authorization_code",
          client_id: client.clientId,
          redirect_uri: redirect,
          code,
          code_verifier: verifier,
          resource,
        })
        .expect(200);
      return exchange.body.access_token as string;
    }
    let token = await consent();
    const version = "2026-07-28",
      name = "hmd_factory_attendance_read";
    const call = (name: string, args: object) =>
      staff
        .post("/mcp")
        .set({
          ...headers,
          Authorization: "Bearer " + token,
          "mcp-method": "tools/call",
          "mcp-name": name,
          "mcp-protocol-version": version,
          Accept: "application/json, text/event-stream",
        })
        .send({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name,
            arguments: args,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": version,
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        });
    await erp.exercise(
      async (name, args, status) => await call(name, args).expect(status),
      async () => {
        await host.close();
        host = start();
      }
    );
    const reportHeaders = { ...headers, "x-csrf-token": csrf };
    const reportArgs = {
      companyId: erp.companyId,
      input: { limit: 1, offset: 0, filters: {}, format: "json" },
      idempotencyKey: "report-1",
    };
    const prepare = () => call("hmd_report_history_prepare", reportArgs);
    expect((await prepare()).body.result?.structuredContent?.approvalId).toBeUndefined();
    await db.insert(userSecurityPermissions).values(
      [employee, admin].flatMap((userId) =>
        ["reports.builder.use", "inventory.cost.view"].map((permission) => ({
          userId,
          companyId: erp.companyId,
          permission,
        }))
      )
    );
    const approval = (await prepare()).body.result.structuredContent;
    expect(approval).toMatchObject({ status: "approval_required" });
    const inbox = "/hmd/reports/" + erp.companyId + "/pending";
    await staff.post(inbox).set(reportHeaders).expect(403);
    await owner.post(inbox).set(headers).expect(403);
    expect((await owner.post(inbox).set(reportHeaders).expect(200)).body.items).toMatchObject([
      { approvalId: approval.approvalId, requestedBy: employee },
    ]);
    await owner.post("/review").set(reportHeaders).send({ approvalId: approval.approvalId }).expect(200);
    await owner
      .post("/decide")
      .set(reportHeaders)
      .send({ approvalId: approval.approvalId, fingerprint: approval.fingerprint, decision: "approve" })
      .expect(200);
    const mine = "/hmd/reports/" + erp.companyId + "/mine";
    expect((await staff.post(mine).set(reportHeaders).expect(200)).body.items).toMatchObject([
      { status: "approved", approvalId: approval.approvalId },
    ]);
    expect((await owner.post(mine).set(reportHeaders).expect(200)).body.items).toEqual([]);
    const execute = () => call("hmd_report_history_execute", { ...reportArgs, approvalId: approval.approvalId });
    const receipt = (await execute()).body.result.structuredContent;
    expect(receipt).toMatchObject({ status: "committed", replayed: false });
    expect((await execute()).body.result.structuredContent).toMatchObject({
      receiptId: receipt.receiptId,
      replayed: true,
    });
    expect((await staff.post(mine).set(reportHeaders).expect(200)).body.items).toEqual([]);
    const url = "/hmd/reports/" + erp.companyId + "/" + receipt.receiptId;
    await owner.post(url).set(reportHeaders).expect(403);
    await staff.post(url).set(headers).expect(403);
    expect(
      (await staff.post(url).set(reportHeaders).expect("cache-control", "private, no-store").expect(200)).body
    ).toMatchObject({
      companyId: erp.companyId,
      rows: [],
    });
    expect((await owner.post(inbox).set(reportHeaders).expect(200)).body.items).toEqual([]);
    for (const [source, format, filters] of [
      ["stock_items", "xlsx", {}],
      ["voucher_lines", "pdf", { asOf: "2026-12-22" }],
    ] as const) {
      const args = {
        ...reportArgs,
        input: { limit: 100, offset: 0, format, filters },
        idempotencyKey: "export-" + format,
      };
      const name = "hmd_report_" + source;
      const prep = (await call(name + "_prepare", args)).body.result.structuredContent;
      expect(prep).toMatchObject({ status: "approval_required" });
      const { approvalId, fingerprint } = prep;
      await owner.post("/review").set(reportHeaders).send({ approvalId }).expect(200);
      await owner.post("/decide").set(reportHeaders).send({ approvalId, fingerprint, decision: "approve" }).expect(200);
      const saved = (await call(name + "_execute", { ...args, approvalId })).body.result;
      expect(saved.structuredContent).toMatchObject({ status: "committed" });
      const link = "/hmd/reports/" + erp.companyId + "/" + saved.structuredContent.receiptId;
      await owner.post(link).set(reportHeaders).expect(403);
      await staff
        .post(link)
        .set(reportHeaders)
        .expect("cache-control", "private, no-store")
        .expect("content-type", format === "pdf" ? /pdf/ : /spreadsheetml/)
        .expect(200);
    }
    await db.delete(userSecurityPermissions).where(eq(userSecurityPermissions.companyId, erp.companyId));
    await staff.post(url).set(reportHeaders).expect(403);
    const journal = async (action: string, input: object, extra: object = {}) => {
      const r = await call("hmd_accounting_journal_post_" + action, { companyId: erp.companyId, input, ...extra });
      expect(r.body.result, action).toMatchObject({ isError: false });
      return r.body.result.structuredContent;
    };
    const plan = (await journal("preview", await erp.journalInput())).data;
    expect(plan).toMatchObject({ status: "ready" });
    const exact = { previewId: plan.previewId, plan: plan.plan };
    const journalKey = { idempotencyKey: "journal-key" };
    const pending = await journal("prepare", exact, journalKey);
    const journalHeaders = { ...headers, "x-csrf-token": csrf };
    await owner.post("/review").set(journalHeaders).send({ approvalId: pending.approvalId }).expect(200);
    await owner
      .post("/decide")
      .set(journalHeaders)
      .send({ approvalId: pending.approvalId, fingerprint: pending.fingerprint, decision: "approve" })
      .expect(200);
    const approved = { ...journalKey, approvalId: pending.approvalId };
    const attempts = await Promise.all(Array.from({ length: 8 }, () => journal("execute", exact, approved)));
    const originals = attempts.filter((row) => row.replayed === false);
    expect(originals).toHaveLength(1);
    const posted = originals[0];
    expect(posted.receiptId).toBeTruthy();
    expect(attempts.filter((row) => row.replayed === true)).toHaveLength(7);
    for (const row of attempts) expect(row).toMatchObject({ status: "committed", receiptId: posted.receiptId });
    expect(posted).toMatchObject({ status: "committed", replayed: false });
    await host.close();
    host = start();
    const changed = structuredClone(exact);
    changed.plan.request.reason = "Altered journal";
    const denied = await call("hmd_accounting_journal_post_execute", {
      companyId: erp.companyId,
      input: changed,
      ...approved,
    });
    expect(denied.body.result?.structuredContent?.receiptId).toBeUndefined();
    expect(await journal("execute", exact, approved)).toMatchObject({ receiptId: posted.receiptId, replayed: true });
    await erp.checkJournal();
    const ledger = async (suffix: string, input: object, extra: object = {}) => {
      const r = await call("hmd_business_erp_accounts_create_" + suffix, { companyId: erp.companyId, input, ...extra });
      expect(r.body.result, suffix).toMatchObject({ isError: false });
      return r.body.result.structuredContent;
    };
    const creation = { code: "HXLED", name: "Synthetic ledger", accountType: "Asset" };
    const ledgerPreview = (await ledger("preview", creation)).data;
    const write = { request: creation, previewId: ledgerPreview.previewId, summary: ledgerPreview.summary };
    const key = { idempotencyKey: "account-create-key" };
    const proposal = await ledger("post_prepare", write, key);
    const ledgerApproval = { approvalId: proposal.approvalId, fingerprint: proposal.fingerprint, decision: "approve" };
    await owner.post("/review").set(journalHeaders).send({ approvalId: proposal.approvalId }).expect(200);
    await owner.post("/decide").set(journalHeaders).send(ledgerApproval).expect(200);
    const executeLedger = () => ledger("post_execute", write, { ...key, approvalId: proposal.approvalId });
    const first = await executeLedger();
    expect(first).toMatchObject({ status: "committed", replayed: false });
    expect(await executeLedger()).toMatchObject({ receiptId: first.receiptId, replayed: true });
    await host.close();
    host = start();
    await measureReads(async () => {
      const response = await call("hmd_remaining_company", { companyId, input: {} });
      if (response.status === 429) {
        expect(response.headers["retry-after"]).toBe("60");
        expect(response.body.result).toBeUndefined();
        return false;
      }
      expect(response.status).toBe(200);
      expect(response.body.result.structuredContent.data).toMatchObject({
        companyId,
        companyType: "factory",
        active: true,
      });
      return true;
    });
    await host.close();
    host = start();
    const details = await call("hmd_remaining_company", { companyId, input: {} });
    expect(details.body.result.structuredContent.data).toMatchObject({
      companyId,
      companyType: "factory",
      active: true,
    });
    const [sack] = await db
      .insert(factorySheetsSacks)
      .values({ companyId, name: "Synthetic sack", quantity: "12", unitPrice: "1.20" })
      .returning();
    const readStock = () => call("hmd_factory_sacks_read", { companyId, input: { itemId: sack.id } });
    expect((await readStock()).body.result?.structuredContent?.data).toBeUndefined();
    await db.insert(userSecurityPermissions).values({ companyId, userId: employee, permission: "inventory.cost.view" });
    expect((await readStock()).body.result.structuredContent.data).toMatchObject({
      companyId,
      itemId: sack.id,
      pieces: 12,
      unitPrice: "1.20",
    });
    await db.delete(userSecurityPermissions).where(eq(userSecurityPermissions.userId, employee));
    expect((await readStock()).body.result?.structuredContent?.data).toBeUndefined();
    const invoke = (id: number) =>
      call(name, { companyId: id, input: { workerId: worker.id, date: factoryAttendanceToday() } });
    const ok = await invoke(companyId).expect(200);
    expect(ok.body.result.structuredContent).toMatchObject({ data: { workerId: worker.id, companyId } });
    expect((await invoke(companyId + 1)).body.result?.structuredContent?.data).toBeUndefined();
    enabled = false;
    expect((await invoke(companyId)).body.result?.structuredContent?.data).toBeUndefined();
    enabled = true;
    const pos = async (key: string, input: object, extra: object = {}) => {
      const response = await call("hmd_remaining_" + key, { companyId: shop.id, input, ...extra }).expect(200);
      expect(response.body.result).toMatchObject({ isError: false });
      return response.body.result.structuredContent;
    };
    const locationId = location.id;
    const created = await pos(
      "draft_create",
      {
        locationId,
        items: [{ stockItemId: item.id, quantity: "2.000", rate: "7.50", amount: "15.00" }],
        notes: "Synthetic",
        total: "15.00",
        clientReference: employee,
      },
      { idempotencyKey: "create" }
    );
    const draftId = Number(created.receiptId.split("-").at(-1));
    const { data } = await pos("pos_draft", { locationId, draftId });
    const preview = await pos("draft_delete_preview", {
      locationId,
      draftId,
      expectedRevision: data.revision,
      reason: "Approved cleanup",
    });
    const input = { previewId: preview.data.previewId, plan: preview.data.plan };
    const idempotencyKey = "delete";
    const { approvalId, fingerprint } = await pos("draft_delete_prepare", input, { idempotencyKey });
    const browserHeaders = { ...headers, "x-csrf-token": csrf };
    await staff.post("/review").set(browserHeaders).send({ approvalId }).expect(403);
    const decision = { approvalId, fingerprint, decision: "approve" };
    await owner.post("/decide").set(browserHeaders).send(decision).expect(403);
    await owner.post("/review").set(browserHeaders).send({ approvalId }).expect(200);
    const second = request.agent(app);
    await second.get("/fixture/admin").expect(204);
    await second.post("/decide").set(browserHeaders).send(decision).expect(403);
    await owner
      .post("/decide")
      .set(browserHeaders)
      .send({ ...decision, fingerprint: "x".repeat(43) })
      .expect(403);
    await owner.post("/decide").set(browserHeaders).send(decision).expect(200);
    await owner.post("/decide").set(browserHeaders).send(decision).expect(403);
    const committed = await pos("draft_delete_execute", input, { idempotencyKey, approvalId });
    expect(committed).toMatchObject({ status: "committed", replayed: false });
    expect(await db.select().from(draftPosSales).where(eq(draftPosSales.id, draftId))).toHaveLength(0);
    const grant = { companyId, employeeId: employee, operations: ["phase10.remaining.company"] };
    expect(() => reviewPilot("observe", [grant, { ...grant, companyId: shop.id }])).toThrow("pilot_scope");
    expect(() => reviewPilot("reads", [{ ...grant, operations: ["phase10.remaining.draft_create"] }])).toThrow(
      "pilot_read"
    );
    expect(() => reviewPilot("ordinary", [{ ...grant, operations: deletion }])).toThrow("pilot_approval");
    pilot = createPilot({ ...options, grants: [grant], enabled: () => enabled }, "observe");
    expect(pilot.toolCount).toBe(1);
    try {
      const read = () => call("hmd_remaining_company", { companyId, input: {} });
      await read().expect(401);
      token = await consent();
      expect((await read()).body.result.structuredContent.data.companyId).toBe(companyId);
      expect(
        (await call("hmd_remaining_draft_create", { companyId, input: {} })).body.result?.structuredContent?.receiptId
      ).toBeUndefined();
      await db.delete(userCompanyRoles).where(eq(userCompanyRoles.userId, employee));
      expect((await read()).body.result?.structuredContent?.data).toBeUndefined();
      pilot.stop("audit");
      enabled = false;
      enabled = true;
      await read().expect(503);
      pilot.stop("operator");
      expect(pilot.snapshot()).toMatchObject({
        stage: "observe",
        companies: 1,
        operations: 1,
        completed: 9,
        serverErrors: 1,
        stopped: "audit",
      });
    } finally {
      await pilot.close();
      pilot = undefined;
    }
  } finally {
    await host.close();
    await db.delete(draftPosSales).where(eq(draftPosSales.userId, employee));
    await db.delete(stockItems).where(eq(stockItems.id, item.id));
    await db.delete(locations).where(eq(locations.id, location.id));
    if (oldReportFlag === undefined) delete process.env.REPORT_BUILDER_ENABLED;
    else process.env.REPORT_BUILDER_ENABLED = oldReportFlag;
    await db.delete(userSecurityPermissions).where(eq(userSecurityPermissions.companyId, erp.companyId));
    await erp.dispose();
    await db.delete(userSecurityPermissions).where(eq(userSecurityPermissions.userId, employee));
    await db.delete(factorySheetsSacks).where(eq(factorySheetsSacks.companyId, companyId));
    await db.delete(factoryWorkers).where(eq(factoryWorkers.id, worker.id));
    await db.delete(userCompanyRoles).where(eq(userCompanyRoles.userId, admin));
    await db.delete(userCompanyRoles).where(eq(userCompanyRoles.userId, employee));
    for (const id of [employee, admin]) await db.delete(users).where(eq(users.id, id));
    await db.delete(companies).where(eq(companies.id, shop.id));
    await db.delete(companies).where(eq(companies.id, companyId));
  }
}, 90000);

async function measureReads(read: () => Promise<boolean>) {
  const samples: number[] = [];
  const start = performance.now();
  for (let wave = 0; wave < 8; wave++) {
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        const at = performance.now();
        if (!(await read())) return;
        samples.push(performance.now() - at);
      })
    );
  }
  const elapsedMs = performance.now() - start;
  expect(samples).toHaveLength(60);
  samples.sort((a, b) => a - b);
  const percentile = (p: number) => Math.ceil(samples[Math.ceil(samples.length * p) - 1]);
  process.stdout.write(
    "HMD read benchmark " +
      JSON.stringify({
        attempted: 64,
        throttled: 64 - samples.length,
        accepted: samples.length,
        concurrency: 8,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        requestsPerSecond: Math.round((samples.length * 1000) / elapsedMs),
      }) +
      "\n"
  );
}
