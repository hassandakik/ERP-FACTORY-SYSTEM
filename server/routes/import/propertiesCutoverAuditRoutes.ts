import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { logger } from "../../lib/logger";
import { TradingImportError } from "../../services/intercompany/containerTradingWorkbook";
import { capturePropertiesCutoverBaseline, previewPropertiesSupplierMappings, freezePropertiesPhase2Review } from "../../services/intercompany/capturePropertiesCutoverBaseline";

import { previewSupplierCentralization } from "../../services/intercompany/supplierCentralizationService";
import { readCentralizedSupplierHistory } from "../../services/intercompany/readCentralizedSupplierHistory";
import { preparePropertiesParentCutoverPlan } from "../../services/intercompany/preparePropertiesParentCutoverPlan";
import { previewHistoricalOtwConversion } from "../../services/intercompany/historicalOtwConversionService";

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
      parentProof:z.strictObject({voucherId:id,receivableAccountId:id,evidence:z.string().trim().min(8).max(2000),localCorrectionVoucherIds:z.array(id).length(2).optional()}).optional(),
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
  if (error instanceof TradingImportError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid audit parameters" });
  logger.error("Properties historical cutover audit failed", { error });
  return res.status(500).json({ message: "Audit failed. No partial baseline or posting was committed." });
}

export function registerPropertiesCutoverAuditRoutes(app: Express) {
  app.get("/api/intercompany-container-trading/cutover-baseline", requireAuth, requireRole("Developer"), async (req, res) => {
    try {
      const query = z.strictObject({
        erpCompanyId: z.string().regex(/^\d+$/).transform(Number).pipe(id),
        asOf: date,
      }).parse(req.query);
      const result = await capturePropertiesCutoverBaseline({ ...actor(req), ...query });
      res.set("Cache-Control", "no-store");
      return res.json(result);
    } catch (error) {
      return sendError(res, error);
    }
  });
  // POST is a read-only computation: it does not persist mappings, journals or a migration job.
  app.post("/api/intercompany-container-trading/cutover-mapping-preview", requireAuth, requireRole("Developer"), validateRequest(mappingInput), async (req, res) => {
    try {
      const input = mappingInput.body.parse(req.body);
      const result = await previewPropertiesSupplierMappings({ ...actor(req), ...input });
      res.set("Cache-Control", "no-store");
      return res.json(result);
    } catch (error) {
      return sendError(res, error);
    }
  });
  app.post("/api/intercompany-container-trading/phase2-review-freeze",requireAuth,requireRole("Developer"),validateRequest(phase2FreezeInput),async(req,res)=>{
    try{const input=phase2FreezeInput.body.parse(req.body);const result=await freezePropertiesPhase2Review({...actor(req),...input});res.set("Cache-Control","no-store");return res.json(result);}catch(error){return sendError(res,error);}
  });
  app.post("/api/intercompany-container-trading/supplier-transfer-preview", requireAuth, requireRole("Developer"), validateRequest(transferPreviewInput), async (req, res) => {
    try {
      const input = transferPreviewInput.body.parse(req.body);
      const result = await previewSupplierCentralization({ ...actor(req), ...input });
      res.set("Cache-Control", "no-store");
      return res.json(result);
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
      const baseline=await capturePropertiesCutoverBaseline({...actor(req),...input});
      if(baseline.digest!==input.baselineDigest)throw new TradingImportError(409,"Accounting evidence changed; capture a new baseline");
      try{
        const result=preparePropertiesParentCutoverPlan(baseline,input);
        res.set("Cache-Control","no-store");
        return res.json(result);
      }catch(error){throw new TradingImportError(400,error instanceof Error?error.message:"Invalid parent cutover plan");}
    }catch(error){return sendError(res,error);}
  });
  app.post("/api/intercompany-container-trading/historical-otw-preview",requireAuth,requireRole("Developer"),validateRequest(otwPreviewInput),async(req,res)=>{
    try{
      const input=otwPreviewInput.body.parse(req.body);
      const result=await previewHistoricalOtwConversion({...actor(req),...input});
      res.set("Cache-Control","no-store");
      return res.json(result);
    }catch(error){return sendError(res,error);}
  });
}
