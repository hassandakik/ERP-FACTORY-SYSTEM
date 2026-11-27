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
import { reportTemplateVersions } from "./reportBuilderDefinition";

/** SQL authority: numbered report builder migration. No runtime DDL. */

export const reportRecipients = pgTable(
  "report_recipients",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    name: text("name").notNull(),
    chatId: text("chat_id").notNull(),
    kind: text("kind").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_recipients_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_recipients_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    unique("report_recipients_chat_uq").on(t.companyId, t.chatId),
    check("report_recipients_kind_ck", sql`${t.kind} = ANY (ARRAY['individual'::text, 'group'::text])`),
    check("report_recipients_chat_ck", sql`char_length(${t.chatId}) > 0`),
  ]
);

export const reportSchedules = pgTable(
  "report_schedules",
  {
    companyId: integer("company_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    templateId: uuid("template_id").notNull(),
    versionId: uuid("version_id").notNull(),
    name: text("name").notNull(),
    timezone: text("timezone").notNull(),
    recurrence: jsonb("recurrence").$type<Record<string, unknown>>().notNull(),
    enabled: boolean("enabled").notNull().default(false),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    principalUserId: varchar("principal_user_id").notNull(),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_schedules_pkey", columns: [t.companyId, t.id] }),
    foreignKey({
      name: "report_schedules_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_schedules_version_fk",
      columns: [t.companyId, t.templateId, t.versionId],
      foreignColumns: [reportTemplateVersions.companyId, reportTemplateVersions.templateId, reportTemplateVersions.id],
    }),
    unique("report_schedules_template_id_uq").on(t.companyId, t.templateId, t.id),
    check("report_schedules_recurrence_ck", sql`jsonb_typeof(${t.recurrence}) = 'object'::text`),
    check("report_schedules_next_run_ck", sql`NOT ${t.enabled} OR ${t.nextRunAt} IS NOT NULL`),
    index("report_schedules_due_idx").on(t.enabled, t.nextRunAt),
    index("report_schedules_template_idx").on(t.companyId, t.templateId),
  ]
);

export const reportScheduleRecipients = pgTable(
  "report_schedule_recipients",
  {
    companyId: integer("company_id").notNull(),
    scheduleId: uuid("schedule_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "report_schedule_recipients_pkey", columns: [t.companyId, t.scheduleId, t.recipientId] }),
    foreignKey({
      name: "report_schedule_recipients_company_fk",
      columns: [t.companyId],
      foreignColumns: [companies.id],
    }),
    foreignKey({
      name: "report_schedule_recipients_schedule_fk",
      columns: [t.companyId, t.scheduleId],
      foreignColumns: [reportSchedules.companyId, reportSchedules.id],
    }),
    foreignKey({
      name: "report_schedule_recipients_recipient_fk",
      columns: [t.companyId, t.recipientId],
      foreignColumns: [reportRecipients.companyId, reportRecipients.id],
    }),
    index("report_schedule_recipients_recipient_idx").on(t.companyId, t.recipientId),
  ]
);
