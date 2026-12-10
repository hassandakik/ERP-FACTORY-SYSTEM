import { getErrorMessage } from "../../../lib/httpHandlers";
import type { Express } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { resolveRequestCompanyId } from "../../../services/security/requestCompanyScope";
import { statusReportTemplates, statusMetrics, statusReportRuns, statusMetricValues } from "@shared/schema";
import { eq, and, asc } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { refreshRunInput, saveRunValuesInput } from "./factoryStatusBuilderRoutesSchemas";
import { registerStatusBuilderMetricRoutes } from "./registerStatusBuilderMetricRoutes";
import { apiError } from "@shared/i18n/serverMessages";

// ─── Source data stubs ────────────────────────────────────────────────────────
// Returns deterministic mock values per (sourceType, date).
// Replace these stubs with real DB queries when integrating with factory data.
async function fetchLinkedValue(
  _companyId: number,
  sourceType: string,
  _sourceField: string,
  operation: string,
  runDate: string
): Promise<{ value: number; warnings: string[] }> {
  if (sourceType === "manual") return { value: 0, warnings: [] };

  // Deterministic seed from date string so the same date always gives the same value
  const seed = runDate
    .replace(/-/g, "")
    .split("")
    .reduce((a, c) => a + c.charCodeAt(0), 0);

  let value = 0;
  if (sourceType === "production") value = 350 + ((seed * 7) % 200);
  if (sourceType === "stock_in") value = 80 + ((seed * 3) % 150);
  if (sourceType === "gate") {
    const inVal = 200 + ((seed * 11) % 180);
    const outVal = 100 + ((seed * 5) % 120);
    value = operation === "in_minus_out" ? inVal - outVal : inVal;
  }

  return {
    value,
    warnings: ["Source integration pending — showing estimated data for this date"],
  };
}

async function ownRun(runId: number, companyId: number) {
  const [run] = await db
    .select()
    .from(statusReportRuns)
    .where(and(eq(statusReportRuns.id, runId), eq(statusReportRuns.companyId, companyId)));
  return run;
}

export function registerFactoryStatusBuilderRoutes(app: Express) {
  // ── GET /api/factory/status-builder/template?companyId=X ──────────────────
  // Returns (or creates) the default template + seed metrics for a company.
  app.get("/api/factory/status-builder/template", requireAuth, async (req, res) => {
    try {
      const companyId = resolveRequestCompanyId(req);
      if (!companyId) return res.status(400).json({ error: "companyId required" });

      let [template] = await db
        .select()
        .from(statusReportTemplates)
        .where(eq(statusReportTemplates.companyId, companyId))
        .limit(1);

      if (!template) {
        const [created] = await db
          .insert(statusReportTemplates)
          .values({ companyId, name: "Default Template" })
          .returning();
        template = created;

        // Seed with the three sample metrics specified in the requirements
        await db.insert(statusMetrics).values([
          {
            templateId: created.id,
            name: "Production",
            beforeSourceType: "manual",
            sourceType: "production",
            sourceField: "quantity",
            operation: "sum",
            filtersJson: {},
            sortOrder: 0,
          },
          {
            templateId: created.id,
            name: "Stock In",
            beforeSourceType: "manual",
            sourceType: "stock_in",
            sourceField: "quantity",
            operation: "sum",
            filtersJson: {},
            sortOrder: 1,
          },
          {
            templateId: created.id,
            name: "In / Out Gate",
            beforeSourceType: "manual",
            sourceType: "gate",
            sourceField: "quantity",
            operation: "in_minus_out",
            filtersJson: {},
            sortOrder: 2,
          },
        ]);
      }

      res.json(template);
    } catch (err: unknown) {
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  registerStatusBuilderMetricRoutes(app);

  // ── POST /api/factory/status-builder/runs/:id/refresh ────────────────────
  // Re-fetches all linked source values; manual adjustments are preserved.
  app.post(
    "/api/factory/status-builder/runs/:id/refresh",
    requireAuth,
    validateRequest(refreshRunInput),
    async (req, res) => {
      try {
        const runId = validatedInput(req, refreshRunInput).params.id;
        const companyId = resolveRequestCompanyId(req);
        if (!companyId) return res.status(400).json({ error: "companyId required" });
        const run = await ownRun(runId, companyId);
        if (!run) return res.status(404).json({ error: "Run not found" });

        const metrics = await db
          .select()
          .from(statusMetrics)
          .where(eq(statusMetrics.templateId, run.templateId))
          .orderBy(asc(statusMetrics.sortOrder));

        const existingValues = await db.select().from(statusMetricValues).where(eq(statusMetricValues.runId, runId));
        const byMetricId = new Map(existingValues.map((v) => [v.metricId, v]));
        const now = new Date();

        for (const metric of metrics) {
          const existing = byMetricId.get(metric.id);
          const manualAdj = toMoney(existing?.manualAdjustment).toNumber();
          const beforeVal = toMoney(existing?.beforeValue).toNumber();

          const { value: linked, warnings } = await fetchLinkedValue(
            run.companyId,
            metric.sourceType,
            metric.sourceField,
            metric.operation,
            run.runDate
          );

          const difference = linked + manualAdj;
          const finalTotal = beforeVal + difference;

          if (existing) {
            await db
              .update(statusMetricValues)
              .set({
                linkedValue: linked.toString(),
                difference: difference.toString(),
                finalTotal: finalTotal.toString(),
                warningsJson: warnings,
                lastRefreshed: now,
                updatedAt: now,
              })
              .where(eq(statusMetricValues.id, existing.id));
          } else {
            await db.insert(statusMetricValues).values({
              runId,
              metricId: metric.id,
              beforeValue: "0",
              linkedValue: linked.toString(),
              manualAdjustment: "0",
              difference: difference.toString(),
              finalTotal: finalTotal.toString(),
              warningsJson: warnings,
              lastRefreshed: now,
            });
          }
        }

        await db.update(statusReportRuns).set({ updatedAt: now }).where(eq(statusReportRuns.id, runId));
        const updated = await db.select().from(statusMetricValues).where(eq(statusMetricValues.runId, runId));
        res.json({ values: updated });
      } catch (err: unknown) {
        res.status(500).json({ error: getErrorMessage(err) });
      }
    }
  );

  // ── PATCH /api/factory/status-builder/runs/:runId/values ─────────────────
  // Saves before values and manual adjustments; recalculates difference + finalTotal.
  app.patch(
    "/api/factory/status-builder/runs/:runId/values",
    requireAuth,
    validateRequest(saveRunValuesInput),
    async (req, res) => {
      try {
        // The schema requires an entries array with an integer metricId on each entry.
        const { params, body } = validatedInput(req, saveRunValuesInput);
        const { runId } = params;
        const { entries } = body;
        const companyId = resolveRequestCompanyId(req);
        if (!companyId) return res.status(400).json({ error: "companyId required" });
        const run = await ownRun(runId, companyId);
        if (!run) return res.status(404).json({ error: "Run not found" });
        const runMetricIds = new Set(
          (
            await db
              .select({ id: statusMetrics.id })
              .from(statusMetrics)
              .where(eq(statusMetrics.templateId, run.templateId))
          ).map((metric) => metric.id)
        );
        if (entries.some((entry) => !runMetricIds.has(entry.metricId))) {
          return res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "entries.metricId" });
        }
        const now = new Date();

        for (const entry of entries) {
          const [existing] = await db
            .select()
            .from(statusMetricValues)
            .where(and(eq(statusMetricValues.runId, runId), eq(statusMetricValues.metricId, entry.metricId)))
            .limit(1);

          const linkedVal = toMoney(existing?.linkedValue).toNumber();
          const beforeVal = entry.beforeValue ?? 0;
          const manualAdj = entry.manualAdjustment ?? 0;
          const difference = linkedVal + manualAdj;
          const finalTotal = beforeVal + difference;

          if (existing) {
            await db
              .update(statusMetricValues)
              .set({
                beforeValue: beforeVal.toString(),
                manualAdjustment: manualAdj.toString(),
                difference: difference.toString(),
                finalTotal: finalTotal.toString(),
                updatedAt: now,
              })
              .where(eq(statusMetricValues.id, existing.id));
          } else {
            await db.insert(statusMetricValues).values({
              runId,
              metricId: entry.metricId,
              beforeValue: beforeVal.toString(),
              linkedValue: "0",
              manualAdjustment: manualAdj.toString(),
              difference: difference.toString(),
              finalTotal: finalTotal.toString(),
              warningsJson: [],
            });
          }
        }

        const updated = await db.select().from(statusMetricValues).where(eq(statusMetricValues.runId, runId));
        res.json({ values: updated });
      } catch (err: unknown) {
        res.status(500).json({ error: getErrorMessage(err) });
      }
    }
  );
}
