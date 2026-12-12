import type { Express } from "express";
import { registerFactoryRefSacLabelRoutes } from "./refSacLabelRoutes";
import { requireAuth } from "../../../auth";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { refSacGenerateBody, refSacListQuery, refSacParams, refSacPriceBody, refSacVoidBody } from "@shared/factoryRefSacContracts";
import { generateRefSacs, listRefSacs, updateRefSacPrice, voidRefSac } from "../../../services/factory/ref-sac-management/refSacManagement";
import { masterBaleRouteContext as context, masterBaleRouteFailure as fail } from "./masterBaleRouteContext";

const listInput = { params: idParams, query: refSacListQuery } satisfies RequestSchemas;
const generateInput = { params: idParams, query: emptyQuery, body: refSacGenerateBody } satisfies RequestSchemas;
const priceInput = { params: refSacParams, query: emptyQuery, body: refSacPriceBody } satisfies RequestSchemas;
const voidInput = { params: refSacParams, query: emptyQuery, body: refSacVoidBody } satisfies RequestSchemas;

export function registerFactoryRefSacRoutes(app: Express) {
  registerFactoryRefSacLabelRoutes(app);
  app.get("/api/factory/master-bales/:id/ref-sacs", requireAuth, validateRequest(listInput), async (req, res) => {
    try {
      const { params, query } = validatedInput(req, listInput);
      const ctx = await context(req, query.expectedCompanyId);
      res.set("Cache-Control", "private, no-store");
      return res.json(await listRefSacs(ctx, params.id, query.page ?? 1));
    } catch (error) {
      return fail(res, error);
    }
  });

  app.post("/api/factory/master-bales/:id/ref-sacs", requireAuth, validateRequest(generateInput), async (req, res) => {
    try {
      const { params, body } = validatedInput(req, generateInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      const result = await generateRefSacs(ctx, params.id, body, req.session.username || ctx.userId);
      return res.status(result.replayed ? 200 : 201).json(result);
    } catch (error) {
      return fail(res, error);
    }
  });

  app.patch("/api/factory/master-bales/:id/ref-sacs/:sackId", requireAuth, validateRequest(priceInput), async (req, res) => {
    try {
      const { params, body } = validatedInput(req, priceInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      return res.json(await updateRefSacPrice(ctx, params.id, params.sackId, body, req.session.username || ctx.userId));
    } catch (error) {
      return fail(res, error);
    }
  });

  app.post("/api/factory/master-bales/:id/ref-sacs/:sackId/void", requireAuth, validateRequest(voidInput), async (req, res) => {
    try {
      const { params, body } = validatedInput(req, voidInput);
      const ctx = await context(req, body.expectedCompanyId, true);
      return res.json(await voidRefSac(ctx, params.id, params.sackId, body, req.session.username || ctx.userId));
    } catch (error) {
      return fail(res, error);
    }
  });
}
