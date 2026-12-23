/** Factory owner-intelligence metadata. None of these tables is read or written by a posting. */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { companies } from "../common";

const id = () => serial("id").primaryKey();
const companyId = () =>
  integer("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" });
const moment = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/** One row per Factory company: the ten switches (default OFF) and their assumptions. */
export const factoryIntelligenceSettings = pgTable(
  "factory_intelligence_settings",
  {
    id: id(),
    companyId: companyId(),
    switches: jsonb("switches").notNull().default({}),
    config: jsonb("config").notNull().default({}),
    revision: integer("revision").notNull().default(0),
    updatedBy: text("updated_by"),
    updatedAt: moment("updated_at"),
  },
  (t) => [unique("fis_company_uq").on(t.companyId)]
);

/** Who changed which switch or assumption, and when. */
export const factoryIntelligenceSettingEvents = pgTable(
  "factory_intelligence_setting_events",
  {
    id: id(),
    companyId: companyId(),
    action: text("action").notNull(),
    changedBy: text("changed_by").notNull(),
    changedByName: text("changed_by_name").notNull(),
    changes: jsonb("changes").notNull().default([]),
    createdAt: moment("created_at"),
  },
  (t) => [index("fise_company_time_idx").on(t.companyId, t.createdAt.desc())]
);

export const factoryIntelligencePreferences = pgTable(
  "factory_intelligence_preferences",
  {
    id: id(),
    companyId: companyId(),
    userId: text("user_id").notNull(),
    feature: text("feature").notNull(),
    preferences: jsonb("preferences").notNull().default({}),
    updatedAt: moment("updated_at"),
  },
  (t) => [unique("fip_user_feature_uq").on(t.companyId, t.userId, t.feature)]
);

export const factoryIntelligenceScenarios = pgTable(
  "factory_intelligence_scenarios",
  {
    id: id(),
    companyId: companyId(),
    feature: text("feature").notNull(),
    name: text("name").notNull(),
    payload: jsonb("payload").notNull(),
    createdBy: text("created_by").notNull(),
    createdByName: text("created_by_name").notNull(),
    createdAt: moment("created_at"),
    updatedAt: moment("updated_at"),
  },
  (t) => [
    check("fisc_name_ck", sql`btrim(${t.name}) <> ''`),
    uniqueIndex("fisc_feature_name_uidx").on(t.companyId, t.feature, sql`lower(${t.name})`),
  ]
);

/** Extra analytical targets, kept apart from the pressing and worker targets. */
export const factoryIntelligenceTargets = pgTable(
  "factory_intelligence_targets",
  {
    id: id(),
    companyId: companyId(),
    dimension: text("dimension").notNull(),
    dimensionKey: text("dimension_key").notNull().default(""),
    period: text("period").notNull(),
    targetKg: numeric("target_kg", { precision: 15, scale: 3 }),
    targetBales: numeric("target_bales", { precision: 12, scale: 2 }),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdBy: text("created_by").notNull(),
    createdAt: moment("created_at"),
  },
  (t) => [
    check(
      "fit_dimension_ck",
      sql`${t.dimension} in ('factory', 'item', 'category', 'grade', 'worker', 'machine', 'department', 'mix_batch')`
    ),
    check("fit_period_ck", sql`${t.period} in ('hour', 'day', 'week', 'month')`),
    check(
      "fit_amount_ck",
      sql`num_nonnulls(${t.targetKg}, ${t.targetBales}) >= 1 and coalesce(${t.targetKg}, 0) >= 0 and coalesce(${t.targetBales}, 0) >= 0`
    ),
    check("fit_dates_ck", sql`${t.effectiveTo} is null or ${t.effectiveTo} >= ${t.effectiveFrom}`),
    index("fit_lookup_idx").on(t.companyId, t.dimension, t.dimensionKey, t.effectiveFrom.desc()),
  ]
);

/** Optional physical counts an owner enters as independent evidence; stock is never changed by them. */
export const factoryIntelligenceObservations = pgTable(
  "factory_intelligence_observations",
  {
    id: id(),
    companyId: companyId(),
    subject: text("subject").notNull(),
    observedOn: date("observed_on").notNull(),
    quantityKg: numeric("quantity_kg", { precision: 15, scale: 3 }),
    bales: integer("bales"),
    value: numeric("value", { precision: 20, scale: 2 }),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    createdByName: text("created_by_name").notNull(),
    createdAt: moment("created_at"),
  },
  (t) => [
    check("fio_subject_ck", sql`${t.subject} in ('raw_material', 'table_balance', 'finished_stock')`),
    check("fio_measure_ck", sql`num_nonnulls(${t.quantityKg}, ${t.bales}, ${t.value}) >= 1`),
    index("fio_subject_date_idx").on(t.companyId, t.subject, t.observedOn.desc()),
  ]
);

/** "Confirmed by owner" marks on dead-stock candidates. */
export const factoryIntelligenceStockReviews = pgTable(
  "factory_intelligence_stock_reviews",
  {
    id: id(),
    companyId: companyId(),
    articleCode: text("article_code").notNull(),
    confirmed: boolean("confirmed").notNull().default(true),
    note: text("note"),
    reviewedBy: text("reviewed_by").notNull(),
    reviewedByName: text("reviewed_by_name").notNull(),
    reviewedAt: moment("reviewed_at"),
  },
  (t) => [unique("fisr_article_uq").on(t.companyId, t.articleCode)]
);
