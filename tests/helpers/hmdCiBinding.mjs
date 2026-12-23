import { expect, inject } from "vitest";

// Resolve the isolated database before importing the ERP pool in each Vitest fork.
const match = /[/\\]hmd-(?:connector|business)-([\w-]+)\.database\.test\.ts$/.exec(expect.getState().testPath ?? "");
if (match) {
  const databases = inject("hmdTestDatabases");
  if (databases) process.env.DATABASE_URL = databases[match[1]] ?? databases.default;
}
