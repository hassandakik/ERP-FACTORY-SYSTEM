/** The read side of every intelligence feature: one report and one page of the records behind it. */
import type { Express, Request, Response, RequestHandler } from "express";
import { z } from "zod";
import { daysBetween, NAMED_PERIODS, type NamedPeriod, namedPeriod } from "@shared/factoryIntelligence/calendar";
import {
  INTELLIGENCE_API_BASE,
  INTELLIGENCE_FEATURE_KEYS,
  type IntelligenceFeatureKey,
} from "@shared/factoryIntelligence/features";
import type { IntelligenceReport } from "@shared/factoryIntelligence/report";
import { parsePlanning, type PlanningScenario } from "@shared/factoryIntelligence/requests";
import { validatedInput, validateRequest } from "../../../lib/validateRequest";
import { agingReport } from "../../../services/factory-intelligence/agingReport";
import { breakEvenReport } from "../../../services/factory-intelligence/breakEvenReport";
import { dashboardReport } from "../../../services/factory-intelligence/dashboardReport";
import { deadStockReport } from "../../../services/factory-intelligence/deadStockReport";
import { detailPage } from "../../../services/factory-intelligence/detailRows";
import { expectedReport } from "../../../services/factory-intelligence/expectedReport";
import { laborReport } from "../../../services/factory-intelligence/laborReport";
import { planningReport } from "../../../services/factory-intelligence/planningReport";
import { liveProfitReport } from "../../../services/factory-intelligence/profitReport";
import { reconciliationReport } from "../../../services/factory-intelligence/reconciliationReport";
import { cachedReport } from "../../../services/factory-intelligence/reportCache";
import {
  firstProductionDay,
  loadFactoryClock,
  type ReportContext,
} from "../../../services/factory-intelligence/reportContext";
import { simulatorReport } from "../../../services/factory-intelligence/simulatorReport";
import { deny, type FeatureAccess, requireFeature, sendFailure } from "./featureGate";

const MAX_DAYS = 3660;
const isoDate = z.iso.date();
const params = z.strictObject({ feature: z.enum(INTELLIGENCE_FEATURE_KEYS) });
const period = {
  /** A named period in the factory's timezone; it wins over the two dates. */
  period: z.enum(NAMED_PERIODS).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  /** Everything since the first production day. */
  all: z.literal("1").optional(),
  fresh: z.literal("1").optional(),
  basis: z.enum(["production", "selling", "orders", "destination"]).optional(),
  destination: z.string().max(200).optional(),
};
const reportInput = { params, query: z.strictObject({ ...period, plan: z.string().max(12_000).optional() }) };
const filter = z.string().max(300).optional();
const detailInput = {
  params,
  query: z.strictObject({
    ...period,
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(500).default(50),
    sort: z.string().max(40).default(""),
    direction: z.enum(["asc", "desc"]).default("desc"),
    search: z.string().trim().max(100).default(""),
    day: filter,
    hour: filter,
    item: filter,
    category: filter,
    grade: filter,
    batch: filter,
    worker: filter,
    department: filter,
    machine: filter,
    destinationName: filter,
    location: filter,
    bucket: filter,
    check: filter,
  }),
};
type PeriodQuery = { [Key in keyof typeof period]?: string };

const REPORTS: Record<
  Exclude<IntelligenceFeatureKey, "production-planning">,
  (context: ReportContext) => Promise<IntelligenceReport>
> = {
  "owner-dashboard": dashboardReport,
  "live-profit": liveProfitReport,
  "break-even": breakEvenReport,
  "expected-actual": expectedReport,
  "price-simulator": simulatorReport,
  "labor-cost": laborReport,
  "stock-aging": agingReport,
  "dead-stock": deadStockReport,
  "balance-control": reconciliationReport,
};

async function buildContext(req: Request, access: FeatureAccess, query: PeriodQuery): Promise<ReportContext | string> {
  const { companyId, state } = access;
  const clock = await loadFactoryClock(companyId);
  const allTime = query.all === "1";
  const named = query.period ? namedPeriod(query.period as NamedPeriod, clock.today) : null;
  const to = allTime ? clock.today : (named?.to ?? query.to ?? clock.today);
  const from = allTime ? ((await firstProductionDay(companyId)) ?? to) : (named?.from ?? query.from ?? to);
  if (from > to) return "The start date is after the end date.";
  if (daysBetween(from, to) > MAX_DAYS) return "Choose a period of at most ten years.";
  const { config } = state;
  const pricing = {
    ...config.pricing,
    ...(query.basis ? { basis: query.basis as typeof config.pricing.basis } : {}),
    ...(query.destination ? { destination: query.destination } : {}),
  };
  if (pricing.basis === "destination" && !pricing.destination) return "Choose a destination for destination prices.";
  return {
    companyId,
    userId: access.actor.userId,
    from,
    to,
    allTime,
    today: clock.today,
    minuteNow: clock.minuteNow,
    timezone: clock.timezone,
    config: { ...config, pricing },
    switches: state.switches,
    costs: access.costs,
    selling: access.selling,
    warnings: new Map(),
    memo: new Map(),
    reader: { role: access.role, session: req.session },
  };
}

function runPlanning(context: ReportContext, plan: PlanningScenario | null) {
  const {
    overrides = {},
    companyIds,
    ...rules
  } = plan ?? { companyIds: context.config.planning.destinationCompanyIds };
  return planningReport(
    {
      ...context,
      config: {
        ...context.config,
        planning: { ...context.config.planning, ...rules, destinationCompanyIds: companyIds },
      },
    },
    { companyIds, overrides }
  );
}

function keyOf(context: ReportContext, feature: string, revision: number, query: object): string {
  const { companyId, userId, from, to, costs, selling, today } = context;
  const { fresh: _fresh, ...rest } = query as { fresh?: string };
  return JSON.stringify([
    companyId,
    feature,
    userId,
    context.reader.role,
    from,
    to,
    today,
    costs,
    selling,
    revision,
    rest,
  ]);
}

export function registerIntelligenceReportRoutes(app: Express, requireAuth: RequestHandler) {
  app.get(
    `${INTELLIGENCE_API_BASE}/:feature/report`,
    requireAuth,
    validateRequest(reportInput),
    async (req: Request, res: Response) => {
      try {
        const {
          params: { feature },
          query,
        } = validatedInput(req, reportInput);
        const access = await requireFeature(req, res, feature);
        if (!access) return;
        const context = await buildContext(req, access, query);
        if (typeof context === "string") return void deny(res, 400, context, "INVALID_PERIOD");
        const plan = query.plan === undefined ? null : parsePlanning(query.plan);
        if (query.plan !== undefined && !plan)
          return void deny(res, 400, "The planning choices are not valid.", "INVALID_PLAN");
        const work = () => (feature === "production-planning" ? runPlanning(context, plan) : REPORTS[feature](context));
        res.json(
          await cachedReport(
            access.companyId,
            keyOf(context, feature, access.state.revision, query),
            query.fresh === "1",
            work
          )
        );
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );

  app.get(
    `${INTELLIGENCE_API_BASE}/:feature/details`,
    requireAuth,
    validateRequest(detailInput),
    async (req: Request, res: Response) => {
      try {
        const {
          params: { feature },
          query,
        } = validatedInput(req, detailInput);
        const access = await requireFeature(req, res, feature);
        if (!access) return;
        const context = await buildContext(req, access, query);
        if (typeof context === "string") return void deny(res, 400, context, "INVALID_PERIOD");
        const {
          page,
          pageSize,
          sort,
          direction,
          search,
          destinationName,
          day,
          hour,
          item,
          category,
          grade,
          batch,
          worker,
          department,
          machine,
          location,
          bucket,
          check,
        } = query;
        const named = {
          day,
          hour,
          item,
          category,
          grade,
          batch,
          worker,
          department,
          machine,
          location,
          bucket,
          check,
          destination: destinationName,
        };
        const filters = Object.fromEntries(
          Object.entries(named).filter((entry): entry is [string, string] => entry[1] !== undefined)
        );
        const work = () =>
          detailPage(context, feature, { filters, search, sort, descending: direction === "desc", page, pageSize });
        res.json(
          await cachedReport(
            access.companyId,
            keyOf(context, `${feature}/details`, access.state.revision, query),
            query.fresh === "1",
            work
          )
        );
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );
}
