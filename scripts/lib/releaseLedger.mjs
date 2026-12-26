/**
 * Replay main's landed changes rather than relying on an Actions run or on
 * the time an author wrote a release note. An explicit note wins; otherwise
 * the merge/squash commit gets a patch and its real title. A history fold is
 * a compaction of the same releases, never a new version.
 */
import { execFileSync } from "node:child_process";

export const LEDGER_ANCHOR = "release-notes/ledger-anchor.txt";

export function releaseGit(root, ...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
}

function optionalGit(root, ...args) {
  try {
    return releaseGit(root, ...args);
  } catch {
    return "";
  }
}

/** Where missing history can be fetched from. A host such as Render can build
 * from a checkout whose origin is missing or unusable, so the repository the
 * host names is tried next. */
function historySources(env = process.env) {
  const slug = env.RENDER_GIT_REPO_SLUG || env.GITHUB_REPOSITORY || "";
  return /^[\w.-]+\/[\w.-]+$/.test(slug) ? ["origin", `https://github.com/${slug}.git`] : ["origin"];
}

/** Deepen in bounded increments until complete. Returns why it stopped, or "" when complete. */
function deepenFrom(root, source, complete) {
  // Name the commit: without a configured remote there is no branch to follow.
  const refs = source === "origin" ? [] : [releaseGit(root, "rev-parse", "HEAD")];
  for (const depth of [64, 256, 1024, 4096]) {
    try {
      execFileSync("git", ["fetch", `--deepen=${depth}`, "--no-tags", source, ...refs], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "ignore", "pipe"],
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      });
    } catch (error) {
      const reason = String(error.stderr || error.message).trim().split("\n")[0];
      return `${source}: ${reason.replace(/\/\/[^/@\s]+@/g, "//")}`;
    }
    if (complete()) return "";
  }
  return `${source}: the required commits were not found`;
}

export function ensureReleaseGit(root, anchor, floor) {
  const shallow = optionalGit(root, "rev-parse", "--is-shallow-repository");
  if (!shallow) throw new Error("Release numbering requires a Git checkout with main's history.");
  // Only the era of per-PR notes is required, not years of unrelated ERP
  // source history on every build.
  const complete = () =>
    optionalGit(root, "rev-list", "--first-parent", anchor).split("\n").includes(floor) &&
    optionalGit(root, "merge-base", anchor, "HEAD") === anchor;
  if (complete()) return;
  const reasons = [];
  for (const source of shallow === "true" ? historySources() : []) {
    const reason = deepenFrom(root, source, complete);
    if (!reason) return;
    reasons.push(reason);
  }
  const details = reasons.length ? ` Tried ${reasons.join("; ")}.` : "";
  throw new Error(
    `Release numbering could not retrieve the required Git history. Build from a checkout containing the release ledger anchor and floor.${details}`
  );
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

function readJson(root, sha, file) {
  return JSON.parse(releaseGit(root, "show", `${sha}:${file}`));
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

function applyLanding(root, state, commit, parent, helpers) {
  const { HISTORY_FILE, parseNote, numberNotes } = helpers;
  const files = changedFiles(root, parent, commit.sha);
  const notes = files.filter(({ file }) => noteFile(file));
  const historyChanged = files.some(({ file }) => file === HISTORY_FILE);
  if (historyChanged) {
    const deleted = notes.filter(({ status }) => status === "D").map(({ file }) => file).sort();
    const foldOnly = files.every(({ file, status }) => file === HISTORY_FILE || (noteFile(file) && status === "D"));
    const sameFiles = JSON.stringify(deleted) === JSON.stringify([...state.pending].sort());
    const sameHistory = JSON.stringify(readJson(root, commit.sha, HISTORY_FILE)) === JSON.stringify(state.history);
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
    note = parseNote(file, releaseGit(root, "show", `${commit.sha}:${file}`));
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
export function readReleaseLedger(root, anchor, floor, helpers, requestedRef) {
  if (!validSha(anchor) || !validSha(floor)) throw new Error("Invalid release ledger anchor or history floor.");
  ensureReleaseGit(root, anchor, floor);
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
