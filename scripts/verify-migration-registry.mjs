#!/usr/bin/env node
/**
 * Pre-merge guard for migrations/.
 *
 * The deploy runner (scripts/db/migrate.mjs) already refuses duplicate or
 * missing migration numbers and edited migrations, but only at deploy time, on
 * the live database. Two PRs that each add the same next number have merged
 * minutes apart and blocked production deploys for hours. This check fails the
 * same cases before merge, without a database:
 *
 *   - file names, numbering (contiguous from 0001, no duplicates) and SQL rules,
 *     using the runner's own loader;
 *   - every migration is listed in scripts/migration-checksums.json with its
 *     checksum, so a shipped migration cannot be edited or removed;
 *   - a new migration must be added to that lock in the same PR. Two PRs adding
 *     the same number both append the same line, so the second gets a merge
 *     conflict instead of a failed deploy.
 *
 *   node scripts/verify-migration-registry.mjs            check
 *   node scripts/verify-migration-registry.mjs --update   lock new migrations
 *
 * --update only appends: it never rewrites the checksum of a locked migration.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { loadMigrations } from "../server/schema/migrationRegistry.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = path.join(root, "scripts", "migration-checksums.json");
const update = process.argv.includes("--update");

let migrations;
try {
  migrations = loadMigrations();
} catch (error) {
  console.error(`Migration registry: ${error.message}`);
  console.error("Renumber your migration to the next free number after main's latest one.");
  process.exit(1);
}

const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : { migrations: [] };
const locked = new Map(lock.migrations.map((entry) => [entry.id, entry.checksum]));
const present = new Map(migrations.map((migration) => [migration.id, migration.checksum]));
const problems = [];

for (const [id, checksum] of locked) {
  if (!present.has(id)) problems.push(`${id}: shipped migration is missing or was renamed. Restore it.`);
  else if (present.get(id) !== checksum)
    problems.push(`${id}: shipped migration was edited. Put the change in a new migration instead.`);
}
const unlocked = migrations.filter((migration) => !locked.has(migration.id));

if (problems.length) {
  console.error("Migration registry: shipped migrations changed.");
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}

if (unlocked.length && update) {
  lock.migrations.push(...unlocked.map(({ id, checksum }) => ({ id, checksum })));
  lock.description =
    "Checksums of migrations in migrations/. Append-only: add new ones with node scripts/verify-migration-registry.mjs --update; never edit a line.";
  writeFileSync(lockPath, JSON.stringify({ description: lock.description, migrations: lock.migrations }, null, 2) + "\n");
  console.log(`Migration registry: locked ${unlocked.map((migration) => migration.id).join(", ")}.`);
} else if (unlocked.length) {
  console.error(`Migration registry: ${unlocked.length} migration(s) not in scripts/migration-checksums.json:`);
  for (const migration of unlocked) console.error(` - ${migration.id}`);
  console.error("Run: node scripts/verify-migration-registry.mjs --update");
  process.exit(1);
} else {
  console.log(`Migration registry: ${migrations.length} migrations, numbered 0001-${String(migrations.length).padStart(4, "0")}, none edited.`);
}
