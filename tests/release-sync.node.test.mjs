import test from "node:test";
import assert from "node:assert/strict";
import { advanceReleaseSnapshot, presentReleaseHistory } from "../scripts/lib/releaseLedgerSync.mjs";
import { createReleaseSyncController } from "../scripts/lib/releaseSyncController.mjs";

const sha = (n) => n.toString(16).padStart(40, "0");
const base = {
  commit: sha(1),
  pending: [],
  history: [{ version: "3.56.5", date: "2026-12-26", changes: ["Verified baseline"] }],
};
const explicit = { bump: "minor", created: "2026-12-25T00:00:00.000Z", changes: ["New feature"] };
const file = "release-notes/feature.json";
const metadata = (n, parent, title, files) => ({
  sha: sha(n),
  parents: [{ sha: sha(parent) }],
  commit: { message: title, committer: { date: "2026-12-26T10:00:00Z" } },
  files,
});
const second = metadata(2, 1, "Small fix (#20) [skip ci]", [{ filename: "source.ts", status: "modified" }]);
const third = metadata(3, 2, "Merge pull request #21 from feature\n\nNew feature", [
  { filename: file, status: "added" },
]);
third.parents.push({ sha: sha(9) });

function fixture({ failThird = false } = {}) {
  return async (url) => {
    if (url.includes("/compare/")) {
      const start = url.includes(sha(2) + "...") ? second.sha : base.commit;
      const commits = start === base.commit ? [second, metadata(9, 1, "Side branch", []), third] : [third];
      return JSON.stringify({ merge_base_commit: { sha: start }, total_commits: commits.length, commits });
    }
    if (url.includes("/commits/" + sha(2))) return JSON.stringify(second);
    if (url.includes("/commits/" + sha(3))) {
      if (failThird) throw new Error("GitHub unavailable");
      return JSON.stringify(third);
    }
    if (url.includes("/" + sha(3) + "/" + file)) return JSON.stringify(explicit);
    throw new Error("Unexpected fixture URL: " + url);
  };
}

test("disabled connectivity keeps the verified version and never claims it is the installed build", async () => {
  let saved = null;
  let online = false;
  const controller = createReleaseSyncController(
    { installedCommit: sha(3), snapshot: base, syncing: true },
    {
      load: async () => saved,
      save: async (s) => {
        saved = s;
      },
      advance: async (s, target) => {
        if (!online) throw new Error("Network unavailable");
        return advanceReleaseSnapshot(s, target, fixture());
      },
    }
  );
  await controller.tick();
  let first = JSON.parse(controller.response())[0];
  assert.equal(first.version, "3.56.5");
  assert.equal(first.buildCommit, sha(1));
  assert.equal(first.installedCommit, sha(3));
  assert.equal(first.syncing, true);
  assert.equal(controller.isSynced(), false);
  online = true;
  await controller.tick();
  first = JSON.parse(controller.response())[0];
  assert.equal(first.version, "3.57.0");
  assert.deepEqual(first.changes, ["New feature"]);
  assert.equal(first.buildCommit, sha(3));
  assert.equal(first.syncing, false);
  assert.equal(saved.commit, sha(3));
  await controller.tick();
  assert.equal(JSON.parse(controller.response()).length, 3);
});

test("mid-recovery failure preserves progress and a restart continues without duplicate versions", async () => {
  const partial = await advanceReleaseSnapshot(base, sha(3), fixture({ failThird: true }));
  assert.equal(partial.commit, sha(2));
  assert.equal(partial.history[0].version, "3.56.6");
  assert.match(partial.history[0].changes[0], /Small fix.*PR #20/);
  let persisted = partial;
  const controller = createReleaseSyncController(
    { installedCommit: sha(3), snapshot: base, syncing: true },
    {
      load: async () => persisted,
      save: async (s) => {
        persisted = s;
      },
      advance: (s, target) => advanceReleaseSnapshot(s, target, fixture()),
    }
  );
  await controller.tick();
  const versions = persisted.history.map((r) => r.version);
  assert.deepEqual(versions, ["3.57.0", "3.56.6", "3.56.5"]);
  assert.equal(new Set(versions).size, 3);
  assert.equal(persisted.pending[0], file);
  assert.equal(presentReleaseHistory(persisted, sha(3))[0].syncing, false);
});

test("verified builds need no network and DB failures do not change their display", async () => {
  let writes = 0;
  const controller = createReleaseSyncController(
    { installedCommit: base.commit, snapshot: base, syncing: false },
    {
      load: async () => {
        throw new Error("Must not load");
      },
      save: async () => {
        if (++writes === 1) throw new Error("DB temporarily unavailable");
      },
      advance: async () => {
        throw new Error("Must not fetch");
      },
    }
  );
  await controller.tick();
  assert.equal(controller.isSynced(), true);
  await controller.tick();
  await controller.tick();
  assert.equal(writes, 2);
});

test("concurrent retry calls share one background recovery", async () => {
  let calls = 0;
  let resolve;
  const blocked = new Promise((r) => {
    resolve = r;
  });
  const controller = createReleaseSyncController(
    { installedCommit: sha(3), snapshot: base, syncing: true },
    {
      load: async () => null,
      save: () => Promise.resolve(),
      advance: async () => {
        calls++;
        await blocked;
        return base;
      },
    }
  );
  const first = controller.tick();
  await controller.tick();
  resolve();
  await first;
  assert.equal(calls, 1);
});

test("large ordinary PRs use exact note-directory changes rather than truncated commit file lists", async () => {
  const large = {
    ...second,
    files: Array.from({ length: 100 }, (_, i) => ({ filename: `source-${i}.ts`, status: "modified" })),
  };
  const get = async (url) => {
    if (url.includes("/compare/"))
      return JSON.stringify({ merge_base_commit: { sha: base.commit }, total_commits: 1, commits: [large] });
    if (url.includes("/commits/")) return JSON.stringify(large);
    if (url.endsWith("/client/src/lib/releaseHistory.json")) return JSON.stringify(base.history);
    if (url.includes("/contents/release-notes?ref=" + sha(1))) return "[]";
    if (url.includes("/contents/release-notes?ref=" + sha(2))) return JSON.stringify([{ path: file, sha: sha(10) }]);
    if (url.endsWith("/" + file)) return JSON.stringify(explicit);
    throw new Error("Unexpected fixture URL: " + url);
  };
  const next = await advanceReleaseSnapshot(base, sha(2), get);
  assert.equal(next.commit, sha(2));
  assert.equal(next.history[0].version, "3.57.0");
  assert.deepEqual(next.history[0].changes, ["New feature"]);
});
