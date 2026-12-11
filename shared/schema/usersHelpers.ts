// Extracted from ./users.ts
import { pgTable, text, varchar, serial, integer, boolean, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "./common";
import { ledgerAccounts } from "./accounting";

export const userCompanyRoles = pgTable(
  "user_company_roles",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id").notNull(),
    companyId: integer("company_id").notNull(),
    role: text("role").notNull(),
    assignedLocationId: integer("assigned_location_id").references(() => locations.id, { onDelete: "restrict" }),
    cashAccountId: integer("cash_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    posStation: integer("pos_station"),
    canSellNegativeStock: boolean("can_sell_negative_stock").notNull().default(false),
    posViewOnly: boolean("pos_view_only").notNull().default(false),
    daybookEditDays: integer("daybook_edit_days").notNull().default(0),
    canAccessCustomers: boolean("can_access_customers").notNull().default(false),
    canDeleteRecords: boolean("can_delete_records").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("user_company_roles_company_idx").on(t.companyId),
  })
);

export const roleFeaturePermissions = pgTable(
  "role_feature_permissions",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    role: text("role").notNull(),
    featureKey: text("feature_key").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyRoleFeature: uniqueIndex("role_feature_permissions_unique").on(t.companyId, t.role, t.featureKey),
  })
);

export const insertRoleFeaturePermissionSchema = createInsertSchema(roleFeaturePermissions)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    role: z.enum([
      "Developer",
      "Admin",
      "Owner",
      "Manager",
      "POS",
      "Normal User",
      "View Only",
      "ERP Tester",
      "Create Only",
    ]),
    featureKey: z.string().min(1, "Feature key is required"),
    enabled: z.boolean().default(true),
  });

/**
 * Individual access overrides: one person's Allow (enabled=true) or Deny
 * (enabled=false) on a role permission key in one company. Rules and hard
 * limits: shared/userAccessOverrides.ts.
 */
export const userFeatureOverrides = pgTable(
  "user_feature_overrides",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    userId: varchar("user_id").notNull(),
    featureKey: text("feature_key").notNull(),
    enabled: boolean("enabled").notNull(),
    reason: text("reason"),
    updatedBy: varchar("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyUserFeature: uniqueIndex("user_feature_overrides_unique").on(t.companyId, t.userId, t.featureKey),
    companyUserIdx: index("user_feature_overrides_company_user_idx").on(t.companyId, t.userId),
  })
);

export type UserFeatureOverrideRow = typeof userFeatureOverrides.$inferSelect;
