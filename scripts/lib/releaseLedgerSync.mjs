/** Background recovery from GitHub's public immutable commit and compare APIs.
 * The same landing rules used at build time are applied to exact first parents.
 * Each tick has a bounded work budget and can persist verified partial progress. */
import { applyLanding } from "./releaseLedger.mjs";
import { HISTORY_FILE, numberNotes, parseNote } from "./releaseNotes.mjs";

const API = "https://api.github.com/repos/hassandakik/ERP-FACTORY-SYSTEM";
const RAW = "https://raw.githubusercontent.com/hassandakik/ERP-FACTORY-SYSTEM";
const SHA = /^[a-f0-9]{40}$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const isNote = (file) => /^release-notes\/[^/]+\.json$/.test(file);

export function compareVersions(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function isVerifiedSnapshot(value) {
  return !!value && SHA.test(value.commit) && Array.isArray(value.pending) &&
    value.pending.every(isNote) && new Set(value.pending).size === value.pending.length &&
    Array.isArray(value.history) && value.history.length > 0 &&
    value.history.every((r, i) => r && VERSION.test(r.version) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
      Array.isArray(r.changes) && r.changes.length > 0 && r.changes.every((c) => typeof c === "string" && c.trim()) &&
      (!i || compareVersions(value.history[i - 1].version, r.version) > 0));
}

export function presentReleaseHistory(snapshot, installedCommit) {
  return [{ ...snapshot.history[0], buildCommit: snapshot.commit, installedCommit,
    syncing: snapshot.commit !== installedCommit }, ...snapshot.history.slice(1)];
}

async function getPublic(url) {
  const headers = { "User-Agent": "dakzo-release-ledger" };
  if (new URL(url).hostname === "api.github.com" && process.env.RELEASE_GITHUB_READ_TOKEN)
    headers.Authorization = "Bearer " + process.env.RELEASE_GITHUB_READ_TOKEN;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Release history HTTP ${response.status}`);
  return response.text();
}

async function json(get, url) {
  return JSON.parse(await get(url));
}

/** Compare returns all commits including side branches; walk the exact installed
 * commit backwards through first parents, never count side branch commits. */
async function firstParentTimeline(base, head, get) {
  if (base === head) return [];
  const url = `${API}/compare/${base}...${head}?per_page=100`;
  const first = await json(get, url);
  if (first.merge_base_commit?.sha !== base) return null;
  if (!Array.isArray(first.commits) || !Number.isSafeInteger(first.total_commits) || first.total_commits < 1)
    throw new Error("GitHub omitted release comparison history.");
  const commits = new Map(first.commits.map((c) => [c.sha, c]));
  const pageCount = Math.ceil(first.total_commits / 100);
  if (pageCount > 100) throw new Error("Release comparison requires a newer verified checkpoint.");
  for (let page = 2; page <= pageCount; page++) {
    const data = await json(get, `${url}&page=${page}`);
    if (!Array.isArray(data.commits)) throw new Error("GitHub omitted a release comparison page.");
    for (const commit of data.commits) commits.set(commit.sha, commit);
  }
  const timeline = [];
  let sha = head;
  while (sha !== base) {
    const commit = commits.get(sha);
    if (!commit || !SHA.test(commit.parents?.[0]?.sha) || timeline.length > commits.size) return null;
    timeline.push(sha);
    sha = commit.parents[0].sha;
  }
  return timeline.reverse();
}

function fileChanges(rows) {
  return rows.flatMap((row) => row.status === "renamed"
    ? [{ file: row.previous_filename, status: "D" }, { file: row.filename, status: "A" }]
    : [{ file: row.filename, status: row.status === "added" || row.status === "copied" ? "A" : row.status === "removed" ? "D" : "M" }]);
}

/** Large PRs can exceed the commit API's 3,000-file cap. For an ordinary
 * landing only the note-directory and immutable numbered-history delta matter.
 * When history itself changes, keep full file proof for a strict fold. */
async function relevantLargeDelta(parent, sha, get) {
  const pathAt = (commit) => `${RAW}/${commit}/${HISTORY_FILE}`;
  if (await get(pathAt(parent)) !== await get(pathAt(sha))) return null;
  const list = async (commit) => {
    const rows = await json(get, `${API}/contents/release-notes?ref=${commit}`);
    if (!Array.isArray(rows) || rows.length >= 1000) return null;
    return new Map(rows.filter((row) => isNote(row.path)).map((row) => [row.path, row.sha]));
  };
  const before = await list(parent), after = await list(sha);
  if (!before || !after) return null;
  const changes = [];
  for (const [file, blob] of after) {
    if (!before.has(file)) changes.push({ file, status: "A" });
    else if (before.get(file) !== blob) changes.push({ file, status: "M" });
  }
  for (const file of before.keys()) if (!after.has(file)) changes.push({ file, status: "D" });
  return changes;
}

async function allFileChanges(url, first, get) {
  let page = first;
  const rows = [...page];
  for (let n = 2; page.length === 100 && n <= 30; n++) {
    page = (await json(get, `${url}&page=${n}`)).files;
    if (!Array.isArray(page)) throw new Error("GitHub omitted a release file page.");
    rows.push(...page);
  }
  if (rows.length >= 3000) throw new Error("GitHub release file list is truncated.");
  return fileChanges(rows);
}

async function fetchLanding(sha, parent, get) {
  const url = `${API}/commits/${sha}?per_page=100`;
  const data = await json(get, url);
  if (data.sha !== sha || data.parents?.[0]?.sha !== parent || !Array.isArray(data.files))
    throw new Error("GitHub returned an unrelated release commit.");
  const [subject, ...body] = data.commit.message.split("\n");
  const reduced = data.files.length === 100 ? await relevantLargeDelta(parent, sha, get) : null;
  const files = reduced ?? await allFileChanges(url, data.files, get);
  const relevant = files.filter(({ file, status }) => (file === HISTORY_FILE || isNote(file)) && status !== "D");
  const texts = new Map();
  for (const { file } of relevant) texts.set(file, await get(`${RAW}/${sha}/${file.split("/").map(encodeURIComponent).join("/")}`));
  return {
    commit: { sha, parent, subject, body: body.join("\n"), date: new Date(data.commit.committer.date).toISOString() },
    files, read: (file) => texts.get(file),
  };
}

/** If rate-limited or interrupted mid-page, return already verified progress.
 * The next retry starts from that commit rather than replaying old releases. */
export async function advanceReleaseSnapshot(base, installedCommit, get = getPublic, limit = 10) {
  if (!isVerifiedSnapshot(base) || !SHA.test(installedCommit)) throw new Error("Invalid release synchronization identity.");
  const timeline = await firstParentTimeline(base.commit, installedCommit, get);
  if (timeline === null) return null;
  let current = base;
  for (const sha of timeline.slice(0, limit)) {
    try {
      const source = await fetchLanding(sha, current.commit, get);
      const state = { history: current.history, pending: new Set(current.pending) };
      applyLanding("", state, source.commit, current.commit, { HISTORY_FILE, parseNote, numberNotes }, source);
      current = { commit: sha, history: state.history, pending: [...state.pending] };
    } catch (error) {
      if (current.commit === base.commit) throw error;
      break;
    }
  }
  return current;
}
