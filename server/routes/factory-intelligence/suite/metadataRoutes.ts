/** Layouts, scenarios, analytical targets, counts and reviews. None of these writes touches a business record. */
import type { Express, Request, Response, RequestHandler } from "express";
import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { INTELLIGENCE_FEATURE_KEYS, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import {
  observationSchema,
  preferencesSchema,
  SCENARIO_FEATURES,
  SCENARIO_SCHEMAS,
  scenarioNameSchema,
  scenarioPayloadSchema,
  stockReviewSchema,
  targetSchema,
} from "@shared/factoryIntelligence/requests";
import {
  emptyBody,
  emptyQuery,
  idParams,
  positiveIntParam,
  validatedInput,
  validateRequest,
} from "../../../lib/validateRequest";
import * as store from "../../../services/factory-intelligence/metadataStore";
import { forgetReports } from "../../../services/factory-intelligence/reportCache";
import { loadTargetOptions } from "../../../services/factory-intelligence/settingsOptions";
import { deny, type FeatureAccess, requireFeature, sendFailure } from "./featureGate";

const featureParams = z.strictObject({ feature: z.enum(INTELLIGENCE_FEATURE_KEYS) });
const scenarioParams = z.strictObject({ feature: z.enum(SCENARIO_FEATURES) });
const oneScenario = z.strictObject({ feature: z.enum(SCENARIO_FEATURES), id: positiveIntParam });

const preferencesInput = { params: featureParams, query: emptyQuery, body: preferencesSchema };
const createInput = {
  params: scenarioParams,
  query: emptyQuery,
  body: z.strictObject({ name: scenarioNameSchema, payload: scenarioPayloadSchema }),
};
const updateInput = {
  params: oneScenario,
  query: emptyQuery,
  body: z.strictObject({ name: scenarioNameSchema.optional(), payload: scenarioPayloadSchema.optional() }),
};
const removeScenarioInput = { params: oneScenario, query: emptyQuery, body: emptyBody };
const removeInput = { params: idParams, query: emptyQuery, body: emptyBody };
const targetInput = { query: emptyQuery, body: targetSchema };
const observationInput = { query: emptyQuery, body: observationSchema };
const reviewInput = { query: emptyQuery, body: stockReviewSchema };

/** Runs a handler for a reader of the feature; every refusal has already been answered. */
function guarded(
  featureOf: (req: Request) => IntelligenceFeatureKey,
  handler: (access: FeatureAccess, req: Request, res: Response) => Promise<unknown>
) {
  return async (req: Request, res: Response) => {
    try {
      const access = await requireFeature(req, res, featureOf(req));
      if (access) await handler(access, req, res);
    } catch (error) {
      sendFailure(res, error);
    }
  };
}

const ownerRole = (role: string) => hasRolePermission(role, "company.privileged");

const PROBLEMS = {
  duplicate: [409, "A scenario with this name already exists."],
  missing: [404, "The scenario no longer exists."],
  full: [409, `Delete a scenario first: at most ${store.MAX_SCENARIOS} can be saved.`],
} as const;
const missing = (res: Response) => deny(res, 404, "This record no longer exists.", "NOT_FOUND");

function registerScenarioRoutes(app: Express, requireAuth: RequestHandler) {
  const listInput = { params: scenarioParams, query: emptyQuery };
  const answer = (res: Response, result: Awaited<ReturnType<typeof store.createScenario>>, status = 200) => {
    if ("row" in result) return res.status(status).json(result.row);
    const [code, message] = PROBLEMS[result.problem];
    return deny(res, code, message, "SCENARIO_NOT_SAVED");
  };

  app.get(
    "/api/factory/intelligence-suite/:feature/scenarios",
    requireAuth,
    validateRequest(listInput),
    guarded(
      (req) => validatedInput(req, listInput).params.feature,
      async ({ companyId }, req, res) =>
        res.json(await store.listScenarios(companyId, validatedInput(req, listInput).params.feature))
    )
  );
  app.post(
    "/api/factory/intelligence-suite/:feature/scenarios",
    requireAuth,
    validateRequest(createInput),
    guarded(
      (req) => validatedInput(req, createInput).params.feature,
      async (access, req, res) => {
        const { params, body } = validatedInput(req, createInput);
        if (!SCENARIO_SCHEMAS[params.feature].safeParse(body.payload).success)
          return deny(res, 400, "The scenario does not belong to this page.", "INVALID_SCENARIO");
        return answer(res, await store.createScenario(access, params.feature, body), 201);
      }
    )
  );
  app.put(
    "/api/factory/intelligence-suite/:feature/scenarios/:id",
    requireAuth,
    validateRequest(updateInput),
    guarded(
      (req) => validatedInput(req, updateInput).params.feature,
      async (access, req, res) => {
        const { params, body } = validatedInput(req, updateInput);
        if (body.payload !== undefined && !SCENARIO_SCHEMAS[params.feature].safeParse(body.payload).success)
          return deny(res, 400, "The scenario does not belong to this page.", "INVALID_SCENARIO");
        return answer(res, await store.updateScenario(access, params.feature, params.id, body));
      }
    )
  );
  app.delete(
    "/api/factory/intelligence-suite/:feature/scenarios/:id",
    requireAuth,
    validateRequest(removeScenarioInput),
    guarded(
      (req) => validatedInput(req, removeScenarioInput).params.feature,
      async (access, req, res) => {
        const { params } = validatedInput(req, removeScenarioInput);
        return (await store.deleteScenario(access, params.feature, params.id))
          ? res.json({ deleted: true })
          : missing(res);
      }
    )
  );
}

function registerTargetRoutes(app: Express, requireAuth: RequestHandler) {
  app.get(
    "/api/factory/intelligence-suite/expected-actual/targets",
    requireAuth,
    guarded(
      () => "expected-actual",
      async ({ companyId }, _req, res) => {
        const [targets, options] = await Promise.all([store.listTargets(companyId), loadTargetOptions(companyId)]);
        return res.json({ targets, options });
      }
    )
  );
  app.post(
    "/api/factory/intelligence-suite/expected-actual/targets",
    requireAuth,
    validateRequest(targetInput),
    guarded(
      () => "expected-actual",
      async (access, req, res) => {
        if (!ownerRole(access.role))
          return deny(res, 403, "Only an owner or administrator can set a target.", "OWNER_ONLY");
        const row = await store.addTarget(access, validatedInput(req, targetInput).body);
        forgetReports(access.companyId);
        return res.status(201).json(row);
      }
    )
  );
  app.delete(
    "/api/factory/intelligence-suite/expected-actual/targets/:id",
    requireAuth,
    validateRequest(removeInput),
    guarded(
      () => "expected-actual",
      async (access, req, res) => {
        if (!ownerRole(access.role))
          return deny(res, 403, "Only an owner or administrator can delete a target.", "OWNER_ONLY");
        const deleted = await store.deleteTarget(access, validatedInput(req, removeInput).params.id);
        forgetReports(access.companyId);
        return deleted ? res.json({ deleted: true }) : missing(res);
      }
    )
  );
}

function registerObservationRoutes(app: Express, requireAuth: RequestHandler) {
  app.post(
    "/api/factory/intelligence-suite/balance-control/observations",
    requireAuth,
    validateRequest(observationInput),
    guarded(
      () => "balance-control",
      async (access, req, res) => {
        if (!ownerRole(access.role))
          return deny(res, 403, "Only an owner or administrator can enter a count.", "OWNER_ONLY");
        const row = await store.addObservation(access, validatedInput(req, observationInput).body);
        forgetReports(access.companyId);
        return res.status(201).json(row);
      }
    )
  );
  app.delete(
    "/api/factory/intelligence-suite/balance-control/observations/:id",
    requireAuth,
    validateRequest(removeInput),
    guarded(
      () => "balance-control",
      async (access, req, res) => {
        if (!ownerRole(access.role))
          return deny(res, 403, "Only an owner or administrator can delete a count.", "OWNER_ONLY");
        const deleted = await store.deleteObservation(access, validatedInput(req, removeInput).params.id);
        forgetReports(access.companyId);
        return deleted ? res.json({ deleted: true }) : missing(res);
      }
    )
  );
}

export function registerIntelligenceMetadataRoutes(app: Express, requireAuth: RequestHandler) {
  const readInput = { params: featureParams, query: emptyQuery };
  app.get(
    "/api/factory/intelligence-suite/:feature/preferences",
    requireAuth,
    validateRequest(readInput),
    guarded(
      (req) => validatedInput(req, readInput).params.feature,
      async (access, req, res) =>
        res.json(await store.loadPreferences(access, validatedInput(req, readInput).params.feature))
    )
  );
  app.put(
    "/api/factory/intelligence-suite/:feature/preferences",
    requireAuth,
    validateRequest(preferencesInput),
    guarded(
      (req) => validatedInput(req, preferencesInput).params.feature,
      async (access, req, res) => {
        const { params, body } = validatedInput(req, preferencesInput);
        return res.json(await store.savePreferences(access, params.feature, body));
      }
    )
  );
  registerScenarioRoutes(app, requireAuth);
  registerTargetRoutes(app, requireAuth);

  app.put(
    "/api/factory/intelligence-suite/dead-stock/reviews",
    requireAuth,
    validateRequest(reviewInput),
    guarded(
      () => "dead-stock",
      async (access, req, res) => {
        if (!ownerRole(access.role))
          return deny(res, 403, "Only an owner or administrator can confirm dead stock.", "OWNER_ONLY");
        const row = await store.saveStockReview(access, validatedInput(req, reviewInput).body);
        forgetReports(access.companyId);
        return res.json(row);
      }
    )
  );
  registerObservationRoutes(app, requireAuth);
}
