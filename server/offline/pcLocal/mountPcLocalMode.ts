/**
 * Full offline mode: what a PC's local copy adds ahead of the ERP's own
 * middleware. Nothing on the cloud: OFFLINE_PC_LOCAL_MODE is set only by the
 * desktop app.
 */
import type { Express } from "express";
import { connectPcLocal, makePcLocalReadOnlyGuard, pcLocalReadOnly } from "./localReadOnlyGuard";
import { makeOfficeSignIn } from "./officeSignIn";

export function mountPcLocalMode(app: Express, env: NodeJS.ProcessEnv = process.env): void {
  const cloudUrl = env.PC_SYNC_CLOUD_URL;
  const secret = env.PC_LOCAL_PEOPLE_KEY;
  if (pcLocalReadOnly(env) && cloudUrl && secret) {
    app.use(makeOfficeSignIn({ cloudUrl, secret, connect: connectPcLocal }));
  }
  app.use(makePcLocalReadOnlyGuard(env));
}
