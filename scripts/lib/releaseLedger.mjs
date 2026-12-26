/**
 * Replay main's landed changes rather than relying on an Actions run or on
 * the time an author wrote a release note. An explicit note wins; otherwise
 * the merge/squash commit gets a patch and its real title. A history fold is
 * a compaction of the same releases, never a new version.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { CHECKPOINT, PUBLIC_REPOSITORY, recoverReleaseLedger } from "./releaseLedgerRecovery.mjs";

export const LEDGER_ANCHOR = "release-notes/ledger-anchor.txt";

export function releaseGit(root, ...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  }).trim();
}

function optionalGit(root, ...args) {
  try {
    return releaseGit(root, ...args);
  } catch {
    return "";
  }
}

export function ensureReleaseGit(root, anchor, floor, buildMode = false) {
  const shallow = optionalGit(root, "rev-parse", "--is-shallow-repository");
  if (!shallow) throw new Error("Release numbering requires a Git checkout with main's history.");
  // Only the era of per-PR notes is required. Deepen in bounded increments
  // rather than fetching years of unrelated ERP source history on every build.
  const complete = () =>
    optionalGit(root, "rev-list", "--first-parent", anchor).split("\n").includes(floor) &&
    optionalGit(root, "merge-base", anchor, "HEAD") === anchor;
  if (complete()) return;
  if (shallow === "true") {
    const head = releaseGit(root, "rev-parse", "HEAD");
    // Render detaches HEAD and can omit origin's default fetch refspec.
    // Fetch the exact checkout, not a branch tip which may already have moved.
    const remotes = ["origin"];
    if (existsSync(path.join(root, CHECKPOINT))) remotes.push(PUBLIC_REPOSITORY);
    for (const remote of remotes) {
      for (const depth of buildMode ? [64] : [64, 256, 1024, 4096]) {
        try {
          execFileSync("git", ["fetch", "--no-tags", `--deepen=${depth}`, remote, head], {
            cwd: root, stdio: ["ignore", "pipe", "ignore"], timeout: buildMode ? 8000 : 30000,
            env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
          });
        } catch {
          break;
        }
        if (complete()) return;
      }
    }
  }
  throw new Error("Release numbering could not retrieve the required Git history. Build from a checkout containing the release ledger anchor and floor.");
}

const validSha = (value) => /^[a-f0-9]{40}$/.test(value);
const noteFile = (file) => /^release-notes\/[^/]+\.json$/.test(file);

function commitInfo(root, sha) {
  const [commit, parents, date, subject, ...body] = releaseGit(root, "show", "-s", "--format=%H%x00%P%x00%cI%x00%s%x00%b", sha).split("\0");
  return { sha: commit, parent: parents.split(" ")[0], date: new Date(date).toISOString(), subject, body: body.join("\0") };
}

function changedFiles(root, parent, sha) {
  const output = releaseGit(root, "diff", "--name-status", "--no-renames", "-z", parent, sha);
  const tokens = output.split("\0").filter(Boolean);
  const changes = [];
  for (let i = 0; i < tokens.length; i += 2) changes.push({ status: tokens[i], file: tokens[i + 1] });
  return changes;
}

function fallbackNote(commit) {
  const merge = /^Merge pull request #(\d+)\b/i.exec(commit.subject);
  const number = merge?.[1] ?? /\(#(\d+)\)\s*(?:\[skip ci\])?\s*$/i.exec(commit.subject)?.[1];
  const subject = (merge ? commit.body.split("\n").find((line) => line.trim()) || commit.subject : commit.subject)
    .replace(/\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]/gi, "")
    .replace(/\s*\(#\d+\)\s*$/, "")
    .trim();
  return {
    bump: "patch",
    created: commit.date,
    changes: [`${subject || "Repository update"} (${number ? "PR #" + number : "commit " + commit.sha.slice(0, 7)}; automatic release note)`],
  };
}

/** For branch/PR previews, treat the entire proposed change as one landing.
 * Actual main deployments are always replayed by first-parent commit order. */
function previewBase(root, head, anchor) {
  if (process.env.RENDER_GIT_BRANCH === "main" || optionalGit(root, "symbolic-ref", "--short", "HEAD") === "main")
    return head;
  for (const ref of ["refs/remotes/origin/main", "refs/heads/main"]) {
    const main = optionalGit(root, "rev-parse", "--verify", ref);
    if (!validSha(main)) continue;
    const base = optionalGit(root, "merge-base", main, head);
    if (validSha(base) && (base === head || releaseGit(root, "rev-list", "--first-parent", base).split("\n").includes(anchor)))
      return base;
  }
  return head;
}

export function applyLanding(root, state, commit, parent, helpers, source) {
  const { HISTORY_FILE, parseNote, numberNotes } = helpers;
  const files = source?.files ?? changedFiles(root, parent, commit.sha);
  const read = source?.read ?? ((file) => releaseGit(root, "show", `${commit.sha}:${file}`));
  const notes = files.filter(({ file }) => noteFile(file));
  const historyChanged = files.some(({ file }) => file === HISTORY_FILE);
  if (historyChanged) {
    const deleted = notes.filter(({ status }) => status === "D").map(({ file }) => file).sort();
    const foldOnly = files.every(({ file, status }) => file === HISTORY_FILE || (noteFile(file) && status === "D"));
    const sameFiles = JSON.stringify(deleted) === JSON.stringify([...state.pending].sort());
    const sameHistory = JSON.stringify(JSON.parse(read(HISTORY_FILE))) === JSON.stringify(state.history);
    if (!foldOnly || !sameFiles || !sameHistory) {
      throw new Error(`Invalid release history fold/edit at ${commit.sha.slice(0, 12)}. Fold current main without other changes.`);
    }
    state.pending.clear();
    return;
  }
  if (notes.some(({ status }) => status !== "A") || notes.length > 1) {
    throw new Error(`Invalid release note changes at ${commit.sha.slice(0, 12)} (one new note per PR; existing notes are immutable).`);
  }
  let note;
  if (notes.length) {
    const { file } = notes[0];
    note = parseNote(file, read(file));
    state.pending.add(file);
    note = { ...note, created: commit.date };
  } else {
    note = fallbackNote(commit);
  }
  state.history = numberNotes(state.history, [note]);
}

/** The anchor is the reviewed pre-automation snapshot (old versions stay
 * immutable). All later main changes are independently numbered even when CI
 * never ran. A rebase/direct-push commit without a PR boundary gets its own
 * patch rather than being silently omitted. */
export function readReleaseLedger(root, anchor, floor, helpers, requestedRef, buildMode = false) {
  if (!validSha(anchor) || !validSha(floor)) throw new Error("Invalid release ledger anchor or history floor.");
  const adapters = { git: releaseGit, commitInfo, applyLanding };
  if (optionalGit(root, "rev-parse", "--is-shallow-repository") === "true") {
    const direct = recoverReleaseLedger(root, helpers, requestedRef, adapters, undefined, true);
    if (direct) return direct;
  }
  try {
    ensureReleaseGit(root, anchor, floor, buildMode);
  } catch (error) {
    if (buildMode) throw error;
    const recovered = recoverReleaseLedger(root, helpers, requestedRef, adapters);
    if (recovered) return recovered;
    throw error;
  }
  const head = releaseGit(root, "rev-parse", requestedRef ?? "HEAD");
  const tip = requestedRef ? head : previewBase(root, head, anchor);
  const timeline = releaseGit(root, "rev-list", "--first-parent", "--reverse", `${anchor}..${tip}`)
    .split("\n").filter(Boolean);
  const baseline = helpers.readBaseline(root, anchor);
  const state = { history: baseline.history, pending: new Set(baseline.notes.map(({ file }) => file)) };
  let parent = anchor;
  for (const sha of timeline) {
    const commit = commitInfo(root, sha);
    if (commit.parent !== parent) throw new Error("Release ledger anchor is not on main's first-parent history.");
    applyLanding(root, state, commit, parent, helpers);
    parent = sha;
  }
  if (parent !== tip) throw new Error("Release ledger could not reach the requested commit.");
  if (tip !== head) applyLanding(root, state, commitInfo(root, head), tip, helpers);
  return state.history;
}
