import { deploymentRuntimeConfig } from "./deploymentPreflight.mjs";
import { runtimeConsole } from "./runtime/runtimeConsole.mjs";

const startedAt = new Date();

export const runtimeReleaseState = Object.freeze({
  buildVersion: deploymentRuntimeConfig.buildVersion,
  environment: deploymentRuntimeConfig.isProduction ? "production" : process.env.NODE_ENV || "development",
  databaseSource: deploymentRuntimeConfig.databaseSource,
  startedAt: startedAt.toISOString(),
});

globalThis.__erpRuntimeRelease = runtimeReleaseState;

runtimeConsole.log(
  JSON.stringify({
    timestamp: startedAt.toISOString(),
    level: "INFO",
    module: "deployment-release",
    action: "release-identified",
    ...runtimeReleaseState,
  })
);
