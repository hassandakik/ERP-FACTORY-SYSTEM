import { expect, inject } from "vitest";

// setupFiles run before the suite imports the ERP pool. Vitest isolates each file.
if (/[/\\]hmd-connector-[\w-]+\.database\.test\.ts$/.test(expect.getState().testPath ?? "")) {
  const database = inject("hmdTestDatabase");
  if (database) process.env.DATABASE_URL = database;
}
