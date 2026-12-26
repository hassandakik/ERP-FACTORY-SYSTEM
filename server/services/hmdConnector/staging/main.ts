import { pool } from "../../../db";
import { logger } from "../../../lib/logger";
import { createStagingApp } from "./stagingApp";
import { readStagingConfig } from "./stagingConfig";
import { prepareStagingAccounts } from "./stagingAccounts";

// Entry point of the hosted read-only connector test service. The live ERP
// server never imports it. See docs/hmd-connector-staging.md.
async function start() {
  const config = readStagingConfig();
  const companyId = await prepareStagingAccounts(config);
  const staging = createStagingApp(config, companyId);
  const server = staging.app.listen(config.port, "0.0.0.0", () =>
    logger.info("[connector-staging] read-only test service is ready", { port: config.port, companyId })
  );
  const stop = () => {
    server.close(() => {
      void Promise.allSettled([staging.close(), pool.end()]).then(() => process.exit(0));
    });
    server.closeIdleConnections();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

start().catch((error: unknown) => {
  logger.error("[connector-staging] could not start", { error });
  process.exit(1);
});
