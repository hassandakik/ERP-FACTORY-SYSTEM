/**
 * Authenticator-app (TOTP) two-factor sign-in (migration 0103).
 *
 * user_two_factor: one encrypted secret per enrolled user, plus the last time
 * step accepted so a code works once. user_two_factor_recovery_codes: hashed,
 * single-use recovery codes. Accessed through
 * server/services/security/twoFactorStore.ts.
 */
import { bigint, foreignKey, pgTable, serial, text, timestamp, unique, varchar } from "drizzle-orm/pg-core";
import { users } from "../users";

export const userTwoFactor = pgTable(
  "user_two_factor",
  {
    userId: varchar("user_id").primaryKey().notNull(),
    secretCiphertext: text("secret_ciphertext").notNull(),
    enabledAt: timestamp("enabled_at", { withTimezone: true }).defaultNow().notNull(),
    lastUsedStep: bigint("last_used_step", { mode: "number" }).default(0).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "user_two_factor_user_id_fkey",
    }).onDelete("cascade"),
  ]
);

export const userTwoFactorRecoveryCodes = pgTable(
  "user_two_factor_recovery_codes",
  {
    id: serial().primaryKey().notNull(),
    userId: varchar("user_id").notNull(),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "user_two_factor_recovery_codes_user_id_fkey",
    }).onDelete("cascade"),
    unique("user_two_factor_recovery_codes_user_hash_key").on(table.userId, table.codeHash),
  ]
);
