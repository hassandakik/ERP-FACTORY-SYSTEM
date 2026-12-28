import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import { createReleaseSyncController } from "../../scripts/lib/releaseSyncController.mjs";
import { isVerifiedSnapshot, type ReleaseRuntimeArtifact } from "../../scripts/lib/releaseLedgerSync.mjs";
import { logger } from "../lib/logger";

const RETRY_MS = 5 * 60 * 1000;

function readArtifact(distPath: string): ReleaseRuntimeArtifact | null {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(distPath, ".release-runtime.json"), "utf8"));
    if (
      !isVerifiedSnapshot(value?.snapshot) ||
      !/^[a-f0-9]{40}$/.test(value.installedCommit) ||
      (!value.syncing && value.installedCommit !== value.snapshot.commit)
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

/** Public, revalidated build information only; no session, user or company data.
 * Mount before static assets so the same endpoint changes when sync completes.
 * The worker is never awaited by startup or health checks. */
export function mountReleaseHistoryRuntime(app: Express, distPath: string): void {
  const artifact = readArtifact(distPath);
  if (!artifact || process.env.RENDER_GIT_BRANCH !== "main") return;
  const controller = createReleaseSyncController(artifact, {
    load: async () => (await import("../services/release/snapshotStore")).loadReleaseSnapshot(),
    save: async (snapshot) => {
      await (await import("../services/release/snapshotStore")).saveReleaseSnapshot(snapshot);
      logger.info("[release] Verified release snapshot persisted", { version: snapshot.history[0].version });
    },
    onError: () => logger.warn("[release] History synchronization deferred; retrying in five minutes."),
  });
  app.get("/release-history.json", (_req, res) => {
    const body = controller.response();
    const etag = createHash("sha256").update(body).digest("base64url");
    res.setHeader("Cache-Control", "public, no-cache");
    res.setHeader("ETag", `W/"${etag}"`);
    res.type("application/json").send(body);
  });
  const timer = setInterval(() => {
    void controller.tick();
  }, RETRY_MS);
  timer.unref();
  setImmediate(() => {
    void controller.tick();
  }).unref();
}
