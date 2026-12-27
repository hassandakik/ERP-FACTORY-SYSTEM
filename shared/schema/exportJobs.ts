import { sql } from "drizzle-orm";
import { check, customType, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export type ExportJobStep = { time: string; message: string; type: "info" | "success" | "error" | "warning" };

/** Background exports someone is waiting for, with the finished file (migration 0122). */
export const exportJobs = pgTable(
  "export_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startedBy: varchar("started_by").notNull(),
    kind: text("kind").$type<"all-companies" | "workbook">().notNull(),
    mode: text("mode").$type<"download" | "email">().notNull(),
    status: text("status").$type<"running" | "done" | "failed">().notNull().default("running"),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    steps: jsonb("steps").$type<ExportJobStep[]>().notNull().default([]),
    error: text("error"),
    content: bytea("content"),
    sizeBytes: integer("size_bytes"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("export_jobs_started_by_idx").on(t.startedBy),
    check("export_jobs_kind_check", sql`${t.kind} IN ('all-companies', 'workbook')`),
    check("export_jobs_mode_check", sql`${t.mode} IN ('download', 'email')`),
    check("export_jobs_status_check", sql`${t.status} IN ('running', 'done', 'failed')`),
  ]
);
