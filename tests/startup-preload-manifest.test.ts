/**
 * The startup preload manifest (server/startupPreload.mjs) is the single place
 * that decides what runs before the server entrypoint and in which order.
 *
 *   - Production and development start through it; production adds the
 *     runtime guards as a second, later --import.
 *   - The read-only schema gate runs first after configuration checks: a
 *     database that does not match this release's migrations stops startup
 *     before anything else touches it.
 *   - Nothing in the chain changes the schema. Schema "bridges"
 *     (server/*Bridge.mjs) no longer exist; migrations/ owns the schema.
 *
 * The order is observed by loading the preload with each step stubbed.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import YAML from "yaml";

const steps = vi.hoisted(() => [] as string[]);
vi.mock("../server/deploymentPreflight.mjs", () => {
  steps.push("load preflight");
  return {};
});
vi.mock("../server/schema/startupSchemaGate.mjs", () => {
  steps.push("load schema gate");
  return {
    runStartupSchemaGateOnce: async () =>
      void steps.push(`run schema gate as ${new URL(process.env.DATABASE_URL ?? "").username}`),
  };
});
vi.mock("../server/startup/startupDataOperations.mjs", () => {
  steps.push("load data operations");
  return { runStartupDataOperations: async () => void steps.push("run data operations") };
});
for (const runtime of ["fxFetchTimeout", "exportBuffer", "scheduledAttachment", "apiPagination"]) {
  vi.doMock(`../server/runtime/${runtime}.mjs`, () => {
    steps.push(`load ${runtime}`);
    return {};
  });
}

const root = process.cwd();

/** The value that follows each `--import` flag in a node command line. */
function preloads(command: string): string[] {
  const words = command.split(/\s+/);
  return words.flatMap((word, index) => (word === "--import" ? [words[index + 1]] : []));
}

describe("startup preload manifest", () => {
  it("is what production and development start with", () => {
    const scripts = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts as Record<
      string,
      string
    >;
    // The migration release step runs in its own process first; the server
    // process itself only verifies the schema.
    const [migrate, server] = scripts.start.split(" && ");
    expect(migrate).toBe("node scripts/db/migrate.mjs deploy");
    expect(preloads(server)).toEqual(["./server/startupPreload.mjs", "./server/runtimeMemoryGuard.mjs"]);
    expect(preloads(scripts.dev)[0]).toBe("./server/startupPreload.mjs");

    const workflow = YAML.parse(fs.readFileSync(path.join(root, ".github/workflows/pr-checks.yml"), "utf8"));
    const runs = Object.values(workflow.jobs as Record<string, { steps?: Array<{ run?: string }> }>).flatMap((job) =>
      (job.steps ?? []).map((step) => step.run ?? "")
    );
    expect(runs.some((run) => preloads(run).includes("./server/startupPreload.mjs"))).toBe(true);
  });

  it("verifies the schema read-only before any other database work, then runs data operations and runtime patches", async () => {
    // The restricted login is chosen before the first connection.
    vi.stubEnv("DATABASE_RESTRICTED_LOGIN", "1");
    vi.stubEnv("DATABASE_URL", "postgresql://owner:secret@localhost/erp");
    vi.stubEnv("MIGRATION_DATABASE_URL", "");
    vi.stubEnv("DATABASE_REQUIRE_RESTRICTED_ROLE", "");
    await import("../server/startupPreload.mjs");
    vi.unstubAllEnvs();
    expect(steps).toEqual([
      "load preflight",
      "load schema gate",
      "run schema gate as erp_app_login",
      "load data operations",
      "run data operations",
      "load fxFetchTimeout",
      "load exportBuffer",
      "load scheduledAttachment",
      "load apiPagination",
    ]);
  });

  it("has no schema bridges and no schema preload left", () => {
    const leftovers = fs
      .readdirSync(path.join(root, "server"))
      .filter((file) => /Bridge\.mjs$|^schemaPreload\.mjs$/.test(file));
    expect(leftovers).toEqual([]);
    expect(fs.existsSync(path.join(root, "server/startup-schema"))).toBe(false);
  });

  it("the server pool module does not run any startup step when imported", async () => {
    steps.length = 0;
    vi.resetModules();
    await import("../server/db");
    expect(steps).toEqual([]);
  });
});
