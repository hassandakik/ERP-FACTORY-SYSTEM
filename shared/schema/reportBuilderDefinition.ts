import { sql } from "drizzle-orm";
import {
  boolean,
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

/** SQL authority: numbered report builder migration. No runtime DDL. */

export const reportTemplates = pgTable(
  "report_templates",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    name: text("name").notNull(),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archived: boolean("archived").notNull().default(false),
    retentionDays: integer("retention_days").notNull().default(365),
  },
  (t) => [
    primaryKey({ name: "report_templates_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_templates_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    check("report_templates_name_ck", sql`char_length(${t.name}) >= 1 AND char_length(${t.name}) <= 200`),
    check("report_templates_retention_ck", sql`${t.retentionDays} >= 1 AND ${t.retentionDays} <= 3650`),
    index("report_templates_name_idx").on(t.companyId, t.name),
  ]
);

export const reportArtifacts = pgTable(
  "report_artifacts",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    kind: text("kind").notNull(),
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "report_artifacts_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_artifacts_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    unique("report_artifacts_storage_key_uq").on(t.storageKey),
    check("report_artifacts_kind_ck", sql`${t.kind} = ANY (ARRAY['template'::text, 'generated'::text])`),
    check("report_artifacts_size_ck", sql`${t.sizeBytes} > 0`),
    check("report_artifacts_sha_ck", sql`${t.sha256} ~ '^[0-9a-f]{64}$'::text`),
    check("report_artifacts_expiry_ck", sql`${t.expiresAt} IS NULL OR ${t.expiresAt} > ${t.createdAt}`),
    index("report_artifacts_expiry_idx").on(t.expiresAt),
  ]
);

export const reportTemplateVersions = pgTable(
  "report_template_versions",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    templateId: uuid("template_id").notNull(),
    versionNo: integer("version_no").notNull(),
    state: text("state").notNull().default("draft"),
    definitionVersion: integer("definition_version").notNull().default(1),
    definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
    sourceArtifactId: uuid("source_artifact_id"),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "report_template_versions_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_template_versions_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_template_versions_template_fk",
      columns: [t.companyId, t.templateId],
      foreignColumns: [reportTemplates.companyId, reportTemplates.id],
    }),
    foreignKey({
      name: "report_template_versions_artifact_fk",
      columns: [t.companyId, t.sourceArtifactId],
      foreignColumns: [reportArtifacts.companyId, reportArtifacts.id],
    }),
    unique("report_template_versions_version_uq").on(t.companyId, t.templateId, t.versionNo),
    unique("report_template_versions_template_id_uq").on(t.companyId, t.templateId, t.id),
    check("report_template_versions_version_ck", sql`${t.versionNo} > 0 AND ${t.definitionVersion} > 0`),
    check("report_template_versions_definition_ck", sql`jsonb_typeof(${t.definition}) = 'object'::text`),
    check("report_template_versions_state_ck", sql`${t.state} = ANY (ARRAY['draft'::text, 'published'::text])`),
    check(
      "report_template_versions_publish_ck",
      sql`${t.state} = 'draft'::text AND ${t.publishedAt} IS NULL OR ${t.state} = 'published'::text AND ${t.publishedAt} IS NOT NULL`
    ),
  ]
);

export const reportAccountGroups = pgTable(
  "report_account_groups",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    name: text("name").notNull(),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archived: boolean("archived").notNull().default(false),
  },
  (t) => [
    primaryKey({ name: "report_account_groups_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_account_groups_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    check("report_account_groups_name_ck", sql`char_length(${t.name}) >= 1 AND char_length(${t.name}) <= 200`),
    index("report_account_groups_name_idx").on(t.companyId, t.name),
  ]
);

export const reportAccountGroupMembers = pgTable(
  "report_account_group_members",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    groupId: uuid("group_id").notNull(),
    sourceCompanyId: integer("source_company_id").notNull(),
    accountKind: text("account_kind").notNull(),
    accountId: integer("account_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_account_group_members_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_account_group_members_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_account_group_members_source_company_fk",
      columns: [t.sourceCompanyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_account_group_members_group_fk",
      columns: [t.companyId, t.groupId],
      foreignColumns: [reportAccountGroups.companyId, reportAccountGroups.id],
    }),
    unique("report_account_group_members_account_uq").on(
      t.companyId,
      t.groupId,
      t.sourceCompanyId,
      t.accountKind,
      t.accountId
    ),
    check("report_account_group_members_account_ck", sql`${t.accountId} > 0`),
    check("report_account_group_members_kind_ck", sql`char_length(${t.accountKind}) > 0`),
    index("report_account_group_members_source_idx").on(t.sourceCompanyId, t.accountKind, t.accountId),
  ]
);

export const reportManualInputHistory = pgTable(
  "report_manual_input_history",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    templateId: uuid("template_id").notNull(),
    inputKey: text("input_key").notNull(),
    revision: integer("revision").notNull(),
    value: jsonb("value").$type<Record<string, unknown>>().notNull(),
    currency: text("currency"),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    reason: text("reason").notNull(),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_manual_input_history_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_manual_input_history_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_manual_input_history_template_fk",
      columns: [t.companyId, t.templateId],
      foreignColumns: [reportTemplates.companyId, reportTemplates.id],
    }),
    unique("report_manual_input_history_revision_uq").on(t.companyId, t.templateId, t.inputKey, t.revision),
    check("report_manual_input_history_revision_ck", sql`${t.revision} > 0`),
    check("report_manual_input_history_value_ck", sql`jsonb_typeof(${t.value}) = 'object'::text`),
    check("report_manual_input_history_expiry_ck", sql`${t.expiresAt} IS NULL OR ${t.expiresAt} > ${t.effectiveAt}`),
    check("report_manual_input_history_key_ck", sql`char_length(${t.inputKey}) > 0`),
    check("report_manual_input_history_reason_ck", sql`char_length(${t.reason}) > 0`),
    index("report_manual_input_history_effective_idx").on(t.companyId, t.templateId, t.inputKey, t.effectiveAt),
  ]
);
