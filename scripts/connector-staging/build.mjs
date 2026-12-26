#!/usr/bin/env node
/**
 * Bundles the hosted read-only connector test service into one file, so its
 * container holds no ERP source, client build or node_modules.
 *
 *   node scripts/connector-staging/build.mjs <output file>
 */
import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";

const outfile = process.argv[2];
if (!outfile?.endsWith(".mjs")) throw new Error("Give the output file, ending in .mjs");
await esbuild.build({
  entryPoints: ["server/services/hmdConnector/staging/main.ts"],
  outfile,
  platform: "node",
  format: "esm",
  bundle: true,
  // Optional peer of an Excel library. The test service never reads from S3.
  external: ["@aws-sdk/client-s3"],
  banner: { js: 'import { createRequire as bundleRequire } from "node:module"; const require = bundleRequire(import.meta.url);' },
  logLevel: "warning",
});
// A bundle that cannot be parsed must fail here, not when the service starts.
execFileSync(process.execPath, ["--check", outfile], { stdio: "inherit" });
