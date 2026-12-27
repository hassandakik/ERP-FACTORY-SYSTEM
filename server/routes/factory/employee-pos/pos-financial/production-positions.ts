import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { utcToday } from "../../../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import {
  factoryProductionPositions,
  factoryProductionPositionRules,
  factoryProductionPositionMemberships,
  factoryWorkers,
} from "@shared/schema";
import { checkFactoryAdmin } from "../../helpers/_helpers";
import {
  emptyBody,
  emptyQuery,
  stringParam,
  validateRequest,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import {
  DATE_RE,
  getPositionState,
  replaceMemberships,
} from "../../../../services/factory/employee-pos/pos-financial/production-positions-helpers";
import { writeRuleVersion } from "../../../../services/factory/employee-pos/pos-financial/production-positions-parts";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

const actor = (req: import("express").Request) =>
  String(req.session?.userId ?? req.session?.username ?? "unknown").slice(0, 100);
const companyIdFor = (req: import("express").Request) => resolveActiveCompanyId(req);

// Fields shared by create and update, without defaults: zod 4's .partial()
// still applies .default() values, so an update built from a defaulted schema
// would reset omitted fields (bonus off, active on, every member removed).
const positionFields = z.object({
  name: z.string().trim().min(1).max(160),
  targetBales: z.coerce.number().int().min(0).max(100000),
  bonusPerExtraBale: z.coerce.number().min(0).max(1000000),
  bonusEnabled: z.boolean(),
  active: z.boolean(),
  workerIds: z.array(z.coerce.number().int().positive()),
  effectiveFrom: z.string().regex(DATE_RE).optional(),
});

const createSchema = positionFields.extend({
  bonusEnabled: positionFields.shape.bonusEnabled.default(false),
  active: positionFields.shape.active.default(true),
  workerIds: positionFields.shape.workerIds.default([]),
});

const updateSchema = positionFields
  .partial()
  .refine((v) => Object.values(v).some((value) => value !== undefined), "No changes supplied");

// Request shapes for validateRequest. They only check the fields' types: the
// handlers still parse with createSchema/updateSchema above, which coerce the
// numbers, apply the defaults and answer their own 400s.
const looseNumber = z.union([z.number(), z.string()]);
const positionRequestFields = {
  name: z.string(),
  targetBales: looseNumber,
  bonusPerExtraBale: looseNumber,
  bonusEnabled: z.boolean().optional(),
  active: z.boolean().optional(),
  workerIds: z.array(looseNumber).optional(),
  effectiveFrom: z.string().optional(),
};
const positionParams = z.strictObject({ id: stringParam });
const createPositionInput = { query: emptyQuery, body: z.strictObject(positionRequestFields) } satisfies RequestSchemas;
const updatePositionInput = {
  params: positionParams,
  query: emptyQuery,
  body: z.strictObject(positionRequestFields).partial(),
} satisfies RequestSchemas;
const archivePositionInput = { params: positionParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

async function validateWorkers(companyId: number, ids: number[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return unique;
  const workers = await db
    .select({ id: factoryWorkers.id })
    .from(factoryWorkers)
    .where(
      and(eq(factoryWorkers.companyId, companyId), eq(factoryWorkers.active, true), inArray(factoryWorkers.id, unique))
    );
  if (workers.length !== unique.length)
    throw new Error("One or more selected workers are inactive or belong to another company");
  return unique;
}

export function registerProductionPositionRoutes(app: Express) {
  app.get("/api/factory/production-positions", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = companyIdFor(req);
      if (!companyId) return sendNoCompanySelected(res);
      const asOf = typeof req.query.asOf === "string" && DATE_RE.test(req.query.asOf) ? req.query.asOf : utcToday();
      const positions = await db
        .select({ id: factoryProductionPositions.id })
        .from(factoryProductionPositions)
        .where(eq(factoryProductionPositions.companyId, companyId))
        .orderBy(asc(factoryProductionPositions.name));
      const result = await Promise.all(positions.map((p) => getPositionState(companyId, p.id, asOf)));
      res.json(result.filter(Boolean));
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  app.get("/api/factory/production-positions/:id/history", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = companyIdFor(req);
      const positionId = Number(req.params.id);
      if (!companyId || !Number.isInteger(positionId)) return res.status(400).json({ message: "Invalid request" });
      const [position] = await db
        .select()
        .from(factoryProductionPositions)
        .where(and(eq(factoryProductionPositions.companyId, companyId), eq(factoryProductionPositions.id, positionId)))
        .limit(1);
      if (!position) return res.status(404).json({ message: "Production position not found" });
      const rules = await db
        .select()
        .from(factoryProductionPositionRules)
        .where(
          and(
            eq(factoryProductionPositionRules.companyId, companyId),
            eq(factoryProductionPositionRules.positionId, positionId)
          )
        )
        .orderBy(desc(factoryProductionPositionRules.effectiveFrom));
      const memberships = await db
        .select({
          id: factoryProductionPositionMemberships.id,
          workerId: factoryProductionPositionMemberships.workerId,
          fullName: factoryWorkers.fullName,
          employeeCode: factoryWorkers.employeeCode,
          effectiveFrom: factoryProductionPositionMemberships.effectiveFrom,
          effectiveTo: factoryProductionPositionMemberships.effectiveTo,
        })
        .from(factoryProductionPositionMemberships)
        .innerJoin(factoryWorkers, eq(factoryWorkers.id, factoryProductionPositionMemberships.workerId))
        .where(
          and(
            eq(factoryProductionPositionMemberships.companyId, companyId),
            eq(factoryProductionPositionMemberships.positionId, positionId)
          )
        )
        .orderBy(desc(factoryProductionPositionMemberships.effectiveFrom), asc(factoryWorkers.fullName));
      res.json({ position, rules, memberships });
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  app.post(
    "/api/factory/production-positions",
    requireAuth,
    validateRequest(createPositionInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = companyIdFor(req);
        if (!companyId) return sendNoCompanySelected(res);
        const body = createSchema.parse(req.body);
        const workerIds = await validateWorkers(companyId, body.workerIds);
        const effectiveFrom = body.effectiveFrom || utcToday();
        const createdBy = actor(req);
        const positionId = await db.transaction(async (tx) => {
          const [position] = await tx
            .insert(factoryProductionPositions)
            .values({ companyId, name: body.name, active: body.active, createdBy })
            .returning({ id: factoryProductionPositions.id });
          await writeRuleVersion(
            tx,
            companyId,
            position.id,
            effectiveFrom,
            {
              targetBales: body.targetBales,
              bonusPerExtraBale: String(body.bonusPerExtraBale),
              bonusEnabled: body.bonusEnabled,
            },
            createdBy
          );
          if (body.active) await replaceMemberships(tx, companyId, position.id, effectiveFrom, workerIds, createdBy);
          return position.id;
        });
        res.status(201).json(await getPositionState(companyId, positionId, effectiveFrom));
      } catch (e: unknown) {
        res.status(400).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.patch(
    "/api/factory/production-positions/:id",
    requireAuth,
    validateRequest(updatePositionInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = companyIdFor(req);
        const positionId = Number(req.params.id);
        if (!companyId || !Number.isInteger(positionId)) return res.status(400).json({ message: "Invalid request" });
        const body = updateSchema.parse(req.body);
        const effectiveFrom = body.effectiveFrom || utcToday();
        const current = await getPositionState(companyId, positionId, effectiveFrom);
        if (!current) return res.status(404).json({ message: "Production position not found" });
        const workerIds =
          body.workerIds === undefined ? current.workerIds : await validateWorkers(companyId, body.workerIds);
        const targetBales = body.targetBales ?? current.targetBales;
        const bonusPerExtraBale = body.bonusPerExtraBale ?? Number(current.bonusPerExtraBale || 0);
        const bonusEnabled = body.bonusEnabled ?? current.bonusEnabled;
        const active = body.active ?? current.active;
        const createdBy = actor(req);
        await db.transaction(async (tx) => {
          await tx
            .update(factoryProductionPositions)
            .set({ name: body.name ?? current.name, active, updatedAt: new Date() })
            .where(
              and(eq(factoryProductionPositions.id, positionId), eq(factoryProductionPositions.companyId, companyId))
            );
          const ruleChanged =
            targetBales !== current.targetBales ||
            Number(bonusPerExtraBale) !== Number(current.bonusPerExtraBale || 0) ||
            bonusEnabled !== current.bonusEnabled;
          if (ruleChanged || !current.ruleEffectiveFrom) {
            await writeRuleVersion(
              tx,
              companyId,
              positionId,
              effectiveFrom,
              {
                targetBales,
                bonusPerExtraBale: String(bonusPerExtraBale),
                bonusEnabled,
              },
              createdBy
            );
          }
          await replaceMemberships(tx, companyId, positionId, effectiveFrom, active ? workerIds : [], createdBy);
        });
        res.json(await getPositionState(companyId, positionId, effectiveFrom));
      } catch (e: unknown) {
        res.status(400).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.delete(
    "/api/factory/production-positions/:id",
    requireAuth,
    validateRequest(archivePositionInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = companyIdFor(req);
        const positionId = Number(req.params.id);
        if (!companyId || !Number.isInteger(positionId)) return res.status(400).json({ message: "Invalid request" });
        const effectiveFrom = utcToday();
        const position = await getPositionState(companyId, positionId, effectiveFrom);
        if (!position) return res.status(404).json({ message: "Production position not found" });
        await db.transaction(async (tx) => {
          await tx
            .update(factoryProductionPositions)
            .set({ active: false, updatedAt: new Date() })
            .where(
              and(eq(factoryProductionPositions.id, positionId), eq(factoryProductionPositions.companyId, companyId))
            );
          await replaceMemberships(tx, companyId, positionId, effectiveFrom, [], actor(req));
        });
        res.json({ ok: true, archived: true });
      } catch (e: unknown) {
        res.status(400).json({ message: getErrorMessage(e) });
      }
    }
  );
}
