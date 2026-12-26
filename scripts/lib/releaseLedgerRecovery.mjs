/** Exact-history recovery for Render's detached, shallow source checkout.
 * The checkpoint is a reviewed main snapshot, not an additional release.
 * All subsequent landings still use the same immutable ledger rules. */
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export const CHECKPOINT = "release-notes/ledger-checkpoint.data";
export const PUBLIC_REPOSITORY = "https://github.com/hassandakik/ERP-FACTORY-SYSTEM.git";
const API = "https://api.github.com/repos/hassandakik/ERP-FACTORY-SYSTEM";
const RAW = "https://raw.githubusercontent.com/hassandakik/ERP-FACTORY-SYSTEM";
const shaPattern = /^[a-f0-9]{40}$/;
const isNote = (file) => /^release-notes\/[^/]+\.json$/.test(file);

export function readVerifiedCheckpoint(root) {
  const file = path.join(root, CHECKPOINT);
  if (!existsSync(file)) return null;
  const checkpoint = JSON.parse(readFileSync(file, "utf8"));
  if (!shaPattern.test(checkpoint.anchor) || !shaPattern.test(checkpoint.numberedHistoryBlob) ||
      !Array.isArray(checkpoint.history) || !checkpoint.history.length ||
      !Object.entries(checkpoint.pending ?? {}).every(([file, sha]) => isNote(file) && shaPattern.test(sha))) {
    throw new Error("Invalid release ledger checkpoint.");
  }
  return checkpoint;
}

function treeNotes(root, head, git) {
  return Object.fromEntries(git(root, "ls-tree", "-r", head, "--", "release-notes").split("\n")
    .map((line) => line.split("\t")).filter(([, file]) => isNote(file))
    .map(([meta, file]) => [file, meta.split(" ")[2]]));
}

/** Even a depth-one commit has its real parent in the raw commit object.
 * When it directly follows the checkpoint, its entire note delta is provable
 * from the checkpoint's blob identities and HEAD's committed tree. */
function directLanding(root, head, checkpoint, helpers, git, commitInfo) {
  const raw = git(root, "cat-file", "-p", head);
  const parent = /^parent ([a-f0-9]{40})$/m.exec(raw)?.[1];
  if (parent !== checkpoint.anchor) return null;
  if (git(root, "rev-parse", `${head}:${helpers.HISTORY_FILE}`) !== checkpoint.numberedHistoryBlob) return null;
  const now = treeNotes(root, head, git);
  const files = Object.keys(now).filter((file) => !checkpoint.pending[file])
    .map((file) => ({ file, status: "A" }));
  for (const [file, blob] of Object.entries(checkpoint.pending)) {
    if (now[file] !== blob) files.push({ file, status: now[file] ? "M" : "D" });
  }
  return { commit: { ...commitInfo(root, head), parent }, files, read: (file) => git(root, "show", `${head}:${file}`) };
}

/** Use the public repository's immutable commit API if Render's origin
 * cannot be deepened. The optional token is read-only and never logged. */
function request(url) {
  const program = `
    const url = new URL(process.argv[1]);
    const headers = { "User-Agent": "dakzo-release-ledger" };
    if (url.hostname === "api.github.com" && process.env.RELEASE_GITHUB_READ_TOKEN)
      headers.Authorization = "Bearer " + process.env.RELEASE_GITHUB_READ_TOKEN;
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Release history HTTP " + response.status);
    process.stdout.write(await response.text());
  `;
  return execFileSync(process.execPath, ["--input-type=module", "-e", program, url], {
    encoding: "utf8", timeout: 25000, maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
  });
}

function remoteLanding(sha, get) {
  const url = `${API}/commits/${sha}?per_page=100`;
  const data = JSON.parse(get(url));
  if (data.sha !== sha || !shaPattern.test(data.parents?.[0]?.sha)) throw new Error("Invalid GitHub release commit.");
  const [subject, ...body] = data.commit.message.split("\n");
  let page = data.files;
  if (!Array.isArray(page)) throw new Error("GitHub omitted release commit files.");
  const rows = [...page];
  for (let n = 2; page.length === 100 && n <= 30; n++) {
    page = JSON.parse(get(`${url}&page=${n}`)).files;
    if (!Array.isArray(page)) throw new Error("GitHub omitted release commit file page.");
    rows.push(...page);
  }
  if (rows.length >= 3000) throw new Error("GitHub release file list is truncated; fetch complete Git history.");
  const files = rows.flatMap((row) => row.status === "renamed"
    ? [{ file: row.previous_filename, status: "D" }, { file: row.filename, status: "A" }]
    : [{ file: row.filename, status: row.status === "added" || row.status === "copied" ? "A" : row.status === "removed" ? "D" : "M" }]);
  return {
    commit: { sha, parent: data.parents[0].sha, date: new Date(data.commit.committer.date).toISOString(), subject, body: body.join("\n") },
    files,
  };
}

export function recoverReleaseLedger(root, helpers, requestedRef, adapters, get = request, directOnly = false) {
  const checkpoint = readVerifiedCheckpoint(root);
  if (!checkpoint) return null;
  const { git, commitInfo, applyLanding } = adapters;
  const head = git(root, "rev-parse", requestedRef ?? "HEAD");
  const state = { history: checkpoint.history, pending: new Set(Object.keys(checkpoint.pending)) };
  if (head === checkpoint.anchor) return state.history;
  const direct = directLanding(root, head, checkpoint, helpers, git, commitInfo);
  if (direct) {
    applyLanding(root, state, direct.commit, direct.commit.parent, helpers, direct);
    return state.history;
  }
  if (directOnly) return null;
  // The common path above needs no network. If merges were skipped or the
  // previous deploy failed, walk every actual first parent; never substitute
  // note author timestamps or a release number from an unrelated deploy.
  const timeline = [];
  let sha = head;
  while (sha !== checkpoint.anchor) {
    if (timeline.length >= 250) throw new Error("Release history recovery exceeded 250 commits; deepen Git or refresh the verified checkpoint.");
    const landing = remoteLanding(sha, get);
    timeline.push(landing);
    sha = landing.commit.parent;
  }
  for (const { commit, files } of timeline.reverse()) {
    const read = (file) => {
      try { return git(root, "show", `${commit.sha}:${file}`); }
      catch { return get(`${RAW}/${commit.sha}/${file.split("/").map(encodeURIComponent).join("/")}`); }
    };
    applyLanding(root, state, commit, commit.parent, helpers, { files, read });
  }
  return state.history;
}
