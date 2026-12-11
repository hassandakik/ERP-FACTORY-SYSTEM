import { resolve } from "node:path";

import {
  createPhonePreviewServer,
  validatePhonePreviewEnvironment,
} from "./phonePreviewServer.mjs";
import { preparePhonePreviewAssets } from "./prepareAssets.mjs";

const configuration = validatePhonePreviewEnvironment(process.env);
const publicRoot = resolve(process.env.OFFLINE_PILOT_PUBLIC_ROOT || "dist/offline-phone-preview-public");
await preparePhonePreviewAssets(resolve("dist/public"), publicRoot);
const server = createPhonePreviewServer({
  publicRoot,
  accessHash: configuration.accessHash,
  cookieSecret: configuration.cookieSecret,
  sessionTtlMs: configuration.sessionTtlMs,
});

server.listen(configuration.port, "0.0.0.0", () => {
  process.stdout.write(`synthetic offline phone preview listening on port ${configuration.port}\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
