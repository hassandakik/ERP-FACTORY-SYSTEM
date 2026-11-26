import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { companies } from "./common";
import { reportTemplateVersions, reportArtifacts } from "./reportBuilderDefinition";
import { reportSchedules, reportRecipients } from "./reportBuilderDelivery";

/** SQL authority: numbered report builder migration. No runtime DDL. */

export const reportRuns = pgTable(
  "report_runs",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    templateId: uuid("template_id").notNull(),
    versionId: uuid("version_id").notNull(),
    scheduleId: uuid("schedule_id"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    mode: text("mode").notNull(),
    state: text("state").notNull().default("queued"),
    principalUserId: varchar("principal_user_id").notNull(),
    cutoffAt: timestamp("cutoff_at", { withTimezone: true }).notNull(),
    timezone: text("timezone").notNull(),
    snapshotMetadata: jsonb("snapshot_metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    artifactId: uuid("artifact_id"),
    claimToken: uuid("claim_token"),
    claimExpiresAt: timestamp("claim_expires_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_runs_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_runs_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_runs_version_fk",
      columns: [t.companyId, t.templateId, t.versionId],
      foreignColumns: [reportTemplateVersions.companyId, reportTemplateVersions.templateId, reportTemplateVersions.id],
    }),
    foreignKey({
      name: "report_runs_schedule_fk",
      columns: [t.companyId, t.templateId, t.scheduleId],
      foreignColumns: [reportSchedules.companyId, reportSchedules.templateId, reportSchedules.id],
    }),
    foreignKey({
      name: "report_runs_artifact_fk",
      columns: [t.companyId, t.artifactId],
      foreignColumns: [reportArtifacts.companyId, reportArtifacts.id],
    }),
    unique("report_runs_occurrence_uq").on(t.companyId, t.scheduleId, t.scheduledFor),
    check("report_runs_mode_ck", sql`${t.mode} = ANY (ARRAY['preview'::text, 'manual'::text, 'scheduled'::text])`),
    check(
      "report_runs_state_ck",
      sql`${t.state} = ANY (ARRAY['queued'::text, 'running'::text, 'validated'::text, 'blocked'::text, 'failed'::text])`
    ),
    check(
      "report_runs_occurrence_ck",
      sql`${t.mode} = 'scheduled'::text AND ${t.scheduleId} IS NOT NULL AND ${t.scheduledFor} IS NOT NULL OR ${t.mode} <> 'scheduled'::text AND ${t.scheduleId} IS NULL AND ${t.scheduledFor} IS NULL`
    ),
    check("report_runs_snapshot_ck", sql`jsonb_typeof(${t.snapshotMetadata}) = 'object'::text`),
    check("report_runs_validated_ck", sql`${t.state} <> 'validated'::text OR ${t.artifactId} IS NOT NULL`),
    check(
      "report_runs_lease_ck",
      sql`${t.claimToken} IS NULL AND ${t.claimExpiresAt} IS NULL OR ${t.claimToken} IS NOT NULL AND ${t.claimExpiresAt} IS NOT NULL`
    ),
    index("report_runs_queue_idx").on(t.state, t.claimExpiresAt, t.createdAt),
    index("report_runs_template_idx").on(t.companyId, t.templateId, t.createdAt),
  ]
);

export const reportRunSources = pgTable(
  "report_run_sources",
  {
    companyId: integer("company_id").notNull(),
    runId: uuid("run_id").notNull(),
    sourceCompanyId: integer("source_company_id").notNull(),
    sourceMetadata: jsonb("source_metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    primaryKey({ name: "report_run_sources_pkey", columns: [t.companyId, t.runId, t.sourceCompanyId] }),
    foreignKey({
      name: "report_run_sources_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_run_sources_source_company_fk",
      columns: [t.sourceCompanyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_run_sources_run_fk",
      columns: [t.companyId, t.runId],
      foreignColumns: [reportRuns.companyId, reportRuns.id],
    }),
    check("report_run_sources_metadata_ck", sql`jsonb_typeof(${t.sourceMetadata}) = 'object'::text`),
  ]
);

export const reportRunValidations = pgTable(
  "report_run_validations",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    runId: uuid("run_id").notNull(),
    code: text("code").notNull(),
    severity: text("severity").notNull(),
    worksheetKey: text("worksheet_key"),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_run_validations_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_run_validations_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_run_validations_run_fk",
      columns: [t.companyId, t.runId],
      foreignColumns: [reportRuns.companyId, reportRuns.id],
    }),
    check(
      "report_run_validations_severity_ck",
      sql`${t.severity} = ANY (ARRAY['pass'::text, 'warning'::text, 'error'::text])`
    ),
    check("report_run_validations_details_ck", sql`jsonb_typeof(${t.details}) = 'object'::text`),
    index("report_run_validations_run_idx").on(t.companyId, t.runId, t.severity),
  ]
);

export const reportDeliveries = pgTable(
  "report_deliveries",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    runId: uuid("run_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    chatIdSnapshot: text("chat_id_snapshot").notNull(),
    state: text("state").notNull().default("queued"),
    claimToken: uuid("claim_token"),
    claimExpiresAt: timestamp("claim_expires_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    providerMessageId: text("provider_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_deliveries_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_deliveries_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_deliveries_run_fk",
      columns: [t.companyId, t.runId],
      foreignColumns: [reportRuns.companyId, reportRuns.id],
    }),
    foreignKey({
      name: "report_deliveries_recipient_fk",
      columns: [t.companyId, t.recipientId],
      foreignColumns: [reportRecipients.companyId, reportRecipients.id],
    }),
    unique("report_deliveries_recipient_uq").on(t.companyId, t.runId, t.recipientId),
    check(
      "report_deliveries_state_ck",
      sql`${t.state} = ANY (ARRAY['queued'::text, 'sending'::text, 'accepted'::text, 'delivered'::text, 'failed'::text, 'uncertain'::text, 'blocked'::text])`
    ),
    check(
      "report_deliveries_lease_ck",
      sql`${t.claimToken} IS NULL AND ${t.claimExpiresAt} IS NULL OR ${t.claimToken} IS NOT NULL AND ${t.claimExpiresAt} IS NOT NULL`
    ),
    check("report_deliveries_chat_ck", sql`char_length(${t.chatIdSnapshot}) > 0`),
    index("report_deliveries_queue_idx").on(t.state, t.nextAttemptAt, t.claimExpiresAt),
  ]
);

export const reportDeliveryAttempts = pgTable(
  "report_delivery_attempts",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    deliveryId: uuid("delivery_id").notNull(),
    attemptNo: integer("attempt_no").notNull(),
    outcome: text("outcome").notNull().default("started"),
    providerMessageId: text("provider_message_id"),
    errorCode: text("error_code"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "report_delivery_attempts_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_delivery_attempts_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_delivery_attempts_delivery_fk",
      columns: [t.companyId, t.deliveryId],
      foreignColumns: [reportDeliveries.companyId, reportDeliveries.id],
    }),
    unique("report_delivery_attempts_attempt_uq").on(t.companyId, t.deliveryId, t.attemptNo),
    check("report_delivery_attempts_attempt_ck", sql`${t.attemptNo} > 0`),
    check(
      "report_delivery_attempts_outcome_ck",
      sql`${t.outcome} = ANY (ARRAY['started'::text, 'accepted'::text, 'failed'::text, 'uncertain'::text])`
    ),
  ]
);

export const reportAuditEvents = pgTable(
  "report_audit_events",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    actorId: varchar("actor_id").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_audit_events_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_audit_events_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    check("report_audit_events_metadata_ck", sql`jsonb_typeof(${t.metadata}) = 'object'::text`),
    index("report_audit_events_entity_idx").on(t.companyId, t.entityType, t.entityId, t.createdAt),
  ]
);
