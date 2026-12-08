import { commitPropertiesProductionOtwCutover, readPropertiesProductionCutoverStatus, productionOtwRequestDigest, productionOtwScopeDigest } from "../../services/intercompany/propertiesProductionCutoverExecution";
import { PRODUCTION_OTW_CONFIRMATION } from "../../services/intercompany/propertiesProductionCutoverApproval";
import { once } from "node:events";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { logger } from "../../lib/logger";
import { TradingImportError } from "../../services/intercompany/containerTradingWorkbook";
import { canonicalAuditChunks } from "../../services/intercompany/cutoverAuditJson";
import { checkpointCutoverAudit, CutoverAuditResourceError, withCutoverAuditRequest } from "../../services/intercompany/cutoverAuditResources";
import { capturePropertiesCutoverBaseline, previewPropertiesSupplierMappings, freezePropertiesPhase2Review } from "../../services/intercompany/capturePropertiesCutoverBaseline";

import { previewSupplierCentralization } from "../../services/intercompany/supplierCentralizationService";
import { readCentralizedSupplierHistory } from "../../services/intercompany/readCentralizedSupplierHistory";
import { preparePropertiesParentCutoverPlan } from "../../services/intercompany/preparePropertiesParentCutoverPlan";
import { previewHistoricalOtwConversion,compactPropertiesCutoverBaseline,previewQuickPropertiesCutover } from "../../services/intercompany/historicalOtwConversionService";
import { commitPropertiesTestCutover, readPropertiesTestCutoverStatus } from "../../services/intercompany/propertiesTestCutoverExecution";
import { TEST_CUTOVER_CONFIRMATION } from "../../services/intercompany/propertiesTestCutoverAuthority";
import {previewPropertiesCreditHandover,commitPropertiesCreditHandover,CREDIT_HANDOVER_CONFIRMATION} from "../../services/intercompany/propertiesCreditHandover";

const id = z.number().int().positive().max(2147483647);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mappingInput = {
  query: emptyQuery,
  body: z.strictObject({
    erpCompanyId: id, asOf: date, baselineDigest: z.string().regex(/^[0-9a-f]{64}$/),
    mappings: z.array(z.strictObject({
      sourceSupplierId: id,
      action: z.enum(["merge", "create", "hold"]),
      targetSupplierId: id.nullable(),
      evidence: z.string().trim().min(1).max(1000),
    })).max(4000),
  }),
} satisfies RequestSchemas;

const phase2FreezeInput={
  query:emptyQuery,
  body:mappingInput.body.extend({
    parentReviews:z.array(z.strictObject({poId:id,action:z.enum(["retain-proof","hold"]),voucherId:id.nullable(),receivableAccountId:id.nullable(),evidence:z.string().trim().min(8).max(2000)})).max(50000),
    creditReviews:z.array(z.strictObject({companyId:id,action:z.enum(["retain-pair","hold"]),receivableAccountId:id.nullable(),evidence:z.string().trim().min(8).max(2000)})).max(80),
  }).strict(),
} satisfies RequestSchemas;

const transferPreviewInput = {
  query: emptyQuery,
  body: mappingInput.body.extend({ postingDate: date, reason: z.string().trim().min(10).max(1000) }).strict(),
} satisfies RequestSchemas;

const otwPreviewInput = {
  query: emptyQuery,
  body: transferPreviewInput.body.extend({
    containerIds: z.array(id).min(1).max(200),
    fullGroup:z.boolean().optional(),
    retainedPartnerSuppliers:z.array(z.strictObject({sourceSupplierId:id,partnerCompanyId:id,evidence:z.string().trim().min(8).max(2000)})).max(100).optional(),
    stockIdentityMode:z.literal("preserve-original-identities").optional(),
    sourcePoNumberMode:z.literal("preserve-original-identities").optional(),
    matchedParentEvidenceReview:z.string().trim().min(8).max(2000).optional(),
    stockMappings:z.array(z.discriminatedUnion("action",[
      z.strictObject({sourceStockItemId:id,action:z.literal("existing"),targetStockItemId:id,evidence:z.string().trim().min(8).max(2000)}),
      z.strictObject({sourceStockItemId:id,action:z.literal("create"),code:z.string().trim().min(1).max(50),name:z.string().trim().min(1).max(500),evidence:z.string().trim().min(8).max(2000)}),
    ])).max(3000).optional(),
    confirmations: z.array(z.strictObject({
      containerId:id,cost:z.string().regex(/^\d+(?:\.\d{1,2})?$/).max(24),
      evidence:z.string().trim().min(8).max(2000),
      parentProof:z.strictObject({voucherId:id,receivableAccountId:id,evidence:z.string().trim().min(8).max(2000),localCorrectionVoucherIds:z.array(id).min(1).max(2).optional(),previousContainerNumber:z.string().trim().regex(/^[A-Za-z]{4}\d{7}$/).optional()}).optional(),
    })).max(200),
  }).strict(),
} satisfies RequestSchemas;

const parentCutoverPreviewInput={
  query:emptyQuery,
  body:z.strictObject({
    erpCompanyId:id,asOf:date,baselineDigest:z.string().regex(/^[0-9a-f]{64}$/),
    childDecisions:z.array(z.strictObject({companyId:id,action:z.enum(["reparent","keep"]),evidence:z.string().trim().min(8).max(2000)})).max(80),
    legacyCredits:z.array(z.strictObject({companyId:id,formerParentReceivableAccountId:id,evidence:z.string().trim().min(8).max(2000)})).max(80),
  }),
} satisfies RequestSchemas;

const quickPreviewBody=z.strictObject({
  erpCompanyId:id,asOf:date,reviewEvidence:z.string().trim().min(8).max(1000),
  otw:otwPreviewInput.body.omit({erpCompanyId:true,asOf:true}).extend({fullGroup:z.literal(true)}).strict(),
  parent:parentCutoverPreviewInput.body.omit({erpCompanyId:true,asOf:true}),
});
const historicalPreviewInput={query:emptyQuery,body:z.union([otwPreviewInput.body,quickPreviewBody])} satisfies RequestSchemas;

const testCommitInput = {
  query: emptyQuery,
  body: z.union([z.strictObject({mode:z.literal("credit-handover"),erpCompanyId:id,asOf:date,expectedDigest:z.string().regex(/^[a-f0-9]{64}$/),backupReference:z.string().trim().min(8).max(2000),confirmation:z.literal(CREDIT_HANDOVER_CONFIRMATION)}),z.strictObject({
    erpCompanyId: id, asOf: date,
    parent: parentCutoverPreviewInput.body.omit({erpCompanyId:true,asOf:true}),
    otw: otwPreviewInput.body.omit({erpCompanyId:true,asOf:true}).extend({fullGroup:z.literal(true)}).strict(),
    expectedOriginalParentDigest:z.string().regex(/^[0-9a-f]{64}$/),
    expectedOriginalOtwDigest:z.string().regex(/^[0-9a-f]{64}$/),
    expectedProvisioningDigest:z.string().regex(/^[0-9a-f]{64}$/),
    provisioningEvidence:z.string().trim().min(8).max(2000),
    expectedContainerCount:z.number().int().min(1).max(200),
    expectedLandedTotal:z.string().regex(/^\d+\.\d{2}$/).max(24),
    confirmation:z.literal(TEST_CUTOVER_CONFIRMATION),
    backupReference:z.string().trim().min(8).max(2000),
  })]),
} satisfies RequestSchemas;

const productionCommitInput = {
  query: emptyQuery,
  body: testCommitInput.body.options[1]
    .omit({ confirmation: true, backupReference: true, expectedContainerCount: true, expectedLandedTotal: true })
    .extend({ approvalId: z.string().uuid(), confirmation: z.literal(PRODUCTION_OTW_CONFIRMATION) }).strict(),
} satisfies RequestSchemas;

const productionDigestInput = {
  query: emptyQuery,
  body: productionCommitInput.body.omit({ approvalId: true, confirmation: true }).strict(),
} satisfies RequestSchemas;

function actor(req: Request) {
  const propertiesCompanyId = Number(req.session.currentCompanyId);
  const userId = req.session.userId;
  const role = req.session.currentRole ?? "";
  if (!Number.isSafeInteger(propertiesCompanyId) || propertiesCompanyId <= 0 || !userId || role !== "Developer") {
    throw new TradingImportError(403, "Choose Properties and sign in as Developer");
  }
  return { propertiesCompanyId, userId, role };
}
function sendError(res: Response, error: unknown) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    // Never complete a partial JSON document with an error or a partial baseline.
    res.destroy();
    return;
  }
  res.set("Cache-Control", "no-store");
  if (error instanceof CutoverAuditResourceError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (error instanceof TradingImportError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid audit parameters" });
  logger.error("Properties historical cutover audit failed", { error });
  return res.status(500).json({ message: "Audit failed. No partial baseline or posting was committed." });
}

/** Hold the admission slot through the actual read and response, including
 * backpressure. Disconnects cancel at collection checkpoints, not by
 * pretending the original database work has already finished. */
async function runAuditRequest<T>(res: Response, operation: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const closed = () => { if (!res.writableFinished) controller.abort(); };
  res.once("close", closed);
  if (res.destroyed) controller.abort();
  try {
    return await withCutoverAuditRequest(controller.signal, () => operation(controller.signal));
  } finally {
    res.off("close", closed);
  }
}

async function sendAuditResult(res: Response, result: unknown, signal: AbortSignal) {
  checkpointCutoverAudit();
  res.set("Cache-Control", "no-store");
  res.set("Content-Type", "application/json; charset=utf-8");
  let chunks = 0;
  for (const chunk of canonicalAuditChunks(result)) {
    if (!res.write(chunk)) await once(res, "drain", { signal });
    if (++chunks % 16 === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      checkpointCutoverAudit();
    }
  }
  checkpointCutoverAudit();
  res.end();
  if (!res.writableFinished) await once(res, "finish", { signal });
  return res;
}

export function registerPropertiesCutoverAuditRoutes(app: Express) {
  app.get("/api/intercompany-container-trading/cutover-baseline", requireAuth, requireRole("Developer"), async (req, res) => {
    try {
      const query = z.strictObject({
        erpCompanyId: z.string().regex(/^\d+$/).transform(Number).pipe(id),
        asOf: date,compact:z.literal("1").optional(),
      }).parse(req.query);
      const {compact,...params}=query;
      const input = { ...actor(req), ...params };
      return await runAuditRequest(res, async (signal) => {
        const baseline=await capturePropertiesCutoverBaseline(input);
        return sendAuditResult(res,compact==="1"?compactPropertiesCutoverBaseline(baseline):baseline,signal);
      });
    } catch (error) {
      return sendError(res, error);
    }
  });
  // POST is a read-only computation: it does not persist mappings, journals or a migration job.
  app.post("/api/intercompany-container-trading/cutover-mapping-preview", requireAuth, requireRole("Developer"), validateRequest(mappingInput), async (req, res) => {
    try {
      const input = mappingInput.body.parse(req.body);
      const request = { ...actor(req), ...input };
      return await runAuditRequest(res, async (signal) => sendAuditResult(res, await previewPropertiesSupplierMappings(request), signal));
    } catch (error) {
      return sendError(res, error);
    }
  });
  app.post("/api/intercompany-container-trading/phase2-review-freeze",requireAuth,requireRole("Developer"),validateRequest(phase2FreezeInput),async(req,res)=>{
    try {
      const input = { ...actor(req), ...phase2FreezeInput.body.parse(req.body) };
      return await runAuditRequest(res, async (signal) => sendAuditResult(res, await freezePropertiesPhase2Review(input), signal));
    } catch (error) { return sendError(res, error); }
  });
  app.post("/api/intercompany-container-trading/supplier-transfer-preview", requireAuth, requireRole("Developer"), validateRequest(transferPreviewInput), async (req, res) => {
    try {
      const input = transferPreviewInput.body.parse(req.body);
      const request = { ...actor(req), ...input };
      return await runAuditRequest(res, async (signal) => sendAuditResult(res, await previewSupplierCentralization(request), signal));
    } catch (error) {
      return sendError(res, error);
    }
  });
  app.get("/api/intercompany-container-trading/supplier-history", requireAuth, requireRole("Developer"), async (req, res) => {
    try {
      const query = z.strictObject({ targetSupplierId: z.string().regex(/^\d+$/).transform(Number).pipe(id),asOf:date.optional() }).parse(req.query);
      const result = await readCentralizedSupplierHistory({ ...actor(req), ...query });
      res.set("Cache-Control", "no-store");
      return res.json(result);
    } catch (error) {
      return sendError(res, error);
    }
  });
  app.post("/api/intercompany-container-trading/parent-cutover-preview",requireAuth,requireRole("Developer"),validateRequest(parentCutoverPreviewInput),async(req,res)=>{
    try{
      const input=parentCutoverPreviewInput.body.parse(req.body);
      const request = { ...actor(req), ...input };
      return await runAuditRequest(res, async (signal) => {
        const baseline = await capturePropertiesCutoverBaseline(request);
        if (baseline.digest !== input.baselineDigest) throw new TradingImportError(409, "Accounting evidence changed; capture a new baseline");
        const result = (() => {
          try { return preparePropertiesParentCutoverPlan(baseline, input); }
          catch (error) { throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid parent cutover plan"); }
        })();
        return sendAuditResult(res, result, signal);
      });
    }catch(error){return sendError(res,error);}
  });
  app.post("/api/intercompany-container-trading/historical-otw-preview",requireAuth,requireRole("Developer"),validateRequest(historicalPreviewInput),async(req,res)=>{
    try{
      const input=historicalPreviewInput.body.parse(req.body);
      const verifiedActor=actor(req);
      return await runAuditRequest(res, async (signal) => sendAuditResult(res,
        "otw" in input?await previewQuickPropertiesCutover({...verifiedActor,...input}):await previewHistoricalOtwConversion({...verifiedActor,...input}),signal));
    }catch(error){return sendError(res,error);}
  });
  app.get("/api/intercompany-container-trading/production-cutover-status", requireAuth, requireRole("Developer"), async (req,res)=>{
    try {
      const query=z.strictObject({erpCompanyId:z.string().regex(/^\d+$/).transform(Number).pipe(id),asOf:date}).parse(req.query);
      res.set("Cache-Control","no-store");
      return res.json(await readPropertiesProductionCutoverStatus({...actor(req),...query}));
    } catch(error) { return sendError(res,error); }
  });
  app.post("/api/intercompany-container-trading/production-cutover-review-export", requireAuth, requireRole("Developer"), validateRequest(productionDigestInput), async (req,res)=>{
    try {
      const body = productionDigestInput.body.parse(req.body);
      const context = actor(req);
      const reviewed = {...context, ...body};
      // Read-only normalization for the offline independent signer. This is
      // not proof of backup, approval, or freshness; the write recomputes it.
      res.set("Cache-Control","no-store");
      return res.json({ ...context, asOf: body.asOf, reviewedBody: body,
        requestDigest: productionOtwRequestDigest(reviewed), scopeDigest: productionOtwScopeDigest(reviewed),
        generatedAt: new Date().toISOString(), productionAuthorizationGranted: false });
    } catch(error) { return sendError(res,error); }
  });
  app.post("/api/intercompany-container-trading/production-cutover-commit", requireAuth, requireRole("Developer"), validateRequest(productionCommitInput), async (req,res)=>{
    try {
      const body = productionCommitInput.body.parse(req.body);
      return await runAuditRequest(res, async () => {
        const result = await commitPropertiesProductionOtwCutover({...actor(req), ...body});
        res.set("Cache-Control","no-store");
        return res.json(result);
      });
    } catch(error) { return sendError(res,error); }
  });
  app.get("/api/intercompany-container-trading/test-cutover-status", requireAuth, requireRole("Developer"), async (req,res)=>{
    try {
      const query=z.strictObject({erpCompanyId:z.string().regex(/^\d+$/).transform(Number).pipe(id),asOf:date,creditHandover:z.literal("1").optional()}).parse(req.query);
      res.set("Cache-Control","no-store");
      return res.json(query.creditHandover==="1"?await previewPropertiesCreditHandover({...actor(req),...query}):await readPropertiesTestCutoverStatus({...actor(req),...query}));
    } catch(error) { return sendError(res,error); }
  });
  app.post("/api/intercompany-container-trading/test-cutover-commit", requireAuth, requireRole("Developer"), validateRequest(testCommitInput), async (req,res)=>{
    try {
      const input=testCommitInput.body.parse(req.body);
      const request={...actor(req),...input};
      // Keep the admission lock until the actual transaction has committed or
      // rolled back. Never stream a successful response before COMMIT returns.
      return await runAuditRequest(res,async ()=>{
        const result="mode" in request?await commitPropertiesCreditHandover(request):await commitPropertiesTestCutover(request);
        res.set("Cache-Control","no-store");
        return res.json(result);
      });
    } catch(error) {
      if (error instanceof TradingImportError || error instanceof CutoverAuditResourceError || error instanceof z.ZodError)
        return sendError(res,error);
      const cause=error instanceof Error?(error.cause??error):error;
      const postgres=cause&&typeof cause==="object"?cause as {code?:unknown;message?:unknown;constraint?:unknown}:{};
      const databaseCode=typeof postgres.code==="string"&&/^[0-9A-Z]{5}$/.test(postgres.code)?postgres.code:null;
      const databaseConstraint=typeof postgres.constraint==="string"&&/^[a-zA-Z0-9_]+$/.test(postgres.constraint)?postgres.constraint:null;
      const reviewedGuard=typeof postgres.message==="string"&&[
        "Properties enrollment requires a consistent reviewed parent and account pair",
        "Reporting pair does not match enrolled cutover",
        "Reporting pair account is foreign, inactive or already assigned",
        "Reporting pair differs from reviewed former credit pair",
        "Reporting pair differs from new parent credit pair",
        "Reporting pair differs from verified resale supplier and receivable",
        "Migration clearing needs the explicit verified account link"
      ].includes(postgres.message)?postgres.message:null;
      logger.error("Isolated Properties test cutover failed or commit outcome needs reconciliation",{error,databaseCode,databaseConstraint,reviewedGuard});
      if (res.destroyed || res.headersSent) return;
      res.set("Cache-Control","no-store");
      // A lost COMMIT response can be ambiguous. The durable event status is
      // authoritative; never tell the operator to retry blindly.
      const detail=error instanceof Error ? error.message : "";
      // Database-driver errors can include full SQL and private bind values.
      // Keep those in restricted server logs, not in the browser response.
      const message=/^Failed query:|\b(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\s+(?:public\.)?["\w]/i.test(detail)
        ? (reviewedGuard??("Database rejected the test transfer"+(databaseCode?" (SQLSTATE "+databaseCode+")":"")+"; inspect the server logs"))
        : detail || "Test transfer failed";
      return res.status(409).json({message:message.slice(0,12000)+". Check test cutover status before any retry.",code:"TEST_CUTOVER_CHECK_STATUS"});
    }
  });
}
