import assert from "node:assert/strict";
import test from "node:test";
import { databaseFreeEnv } from "../scripts/lib/database-free-env.mjs";
import { targetsDisposableTestDatabase } from "./helpers/disposableTestDatabase.mjs";

const PRODUCTION_URL = "postgresql://erp_user:secret@dpg-example-a.oregon-postgres.render.com/erp_db";
const LOCAL_URL = "postgresql://postgres:postgres@localhost:5432/heliumdb";

test("the build gate environment carries no database settings", () => {
  const env = databaseFreeEnv({
    DATABASE_URL: PRODUCTION_URL,
    MIGRATION_DATABASE_URL: PRODUCTION_URL,
    PHASE8_TEST_DATABASE_URL: LOCAL_URL,
    PGHOST: "dpg-example-a",
    PGPORT: "5432",
    PGUSER: "erp_user",
    PGPASSWORD: "secret",
    PGDATABASE: "erp_db",
    PGSSLMODE: "require",
    NODE_OPTIONS: "--max-old-space-size=4096",
    PATH: "/usr/bin",
    RENDER: "true",
  });
  assert.deepEqual(env, { NODE_OPTIONS: "--max-old-space-size=4096", PATH: "/usr/bin", RENDER: "true" });
});

test("test cleanup never targets a remote database", () => {
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", DATABASE_URL: PRODUCTION_URL }), false);
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", PGHOST: "dpg-example-a" }), false);
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", DATABASE_URL: "not a url" }), false);
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test" }), false);
});

test("test cleanup never runs in a Render build or a production process, even on a local address", () => {
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", RENDER: "true", DATABASE_URL: LOCAL_URL }), false);
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "production", DATABASE_URL: LOCAL_URL }), false);
});

test("test cleanup still runs on the local databases CI and developers use", () => {
  for (const url of [
    LOCAL_URL,
    "postgresql://postgres:postgres@127.0.0.1:55431/heliumdb",
    "postgresql://postgres@[::1]:5432/main_ci",
    "postgresql://postgres:password@helium/heliumdb",
  ]) {
    assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", DATABASE_URL: url }), true, url);
  }
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", PGHOST: "helium" }), true);
  assert.equal(targetsDisposableTestDatabase({ NODE_ENV: "test", PGHOST: "/var/run/postgresql" }), true);
});
