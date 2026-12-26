/**
 * The ERP version and release history.
 *
 * client/src/lib/releaseHistory.json holds the numbered releases. Each file in
 * release-notes/ is one merged change that has no number yet. The number is
 * worked out here, so two pull requests never compete for the same one.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { LEDGER_ANCHOR, readReleaseLedger, releaseGit } from "./releaseLedger.mjs";

export const HISTORY_FILE = "client/src/lib/releaseHistory.json";
export const NOTES_DIR = "release-notes";
export const BUMPS = ["patch", "minor", "major"];

export function nextVersion(version, bump) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** Throws with a readable reason when a note file is not usable. */
export function parseNote(file, text) {
  const fail = (reason) => {
    throw new Error(`${file}: ${reason}`);
  };
  let note;
  try {
    note = JSON.parse(text);
  } catch {
    fail("is not valid JSON");
  }
  if (!BUMPS.includes(note?.bump)) fail(`"bump" must be one of ${BUMPS.join(", ")}`);
  const created = typeof note.created === "string" ? new Date(note.created) : null;
  if (!created || Number.isNaN(created.getTime()) || created.toISOString() !== note.created) {
    fail('"created" must be a UTC time such as 2026-12-25T10:00:00.000Z');
  }
  const { changes } = note;
  if (!Array.isArray(changes) || changes.length === 0) fail('"changes" must list at least one note');
  if (!changes.every((change) => typeof change === "string" && change.trim())) fail("has an empty note");
  if (new Set(changes).size !== changes.length) fail("repeats a note");
  return { file, bump: note.bump, created: note.created, changes };
}

/**
 * When each note reached this branch: 0 for the first. Empty without Git. In a
 * shallow clone the oldest commit appears to add every older note, so they tie.
 */
function mergeOrder(root, ref = "HEAD") {
  let log;
  try {
    const args = ["log", "--first-parent", "-m", "--no-renames", "--diff-filter=A", "--format=tformat:commit", "--name-only"];
    log = execFileSync("git", [...args, ref, "--", NOTES_DIR], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15000,
    });
  } catch {
    return new Map();
  }
  const order = new Map();
  let position = 0;
  for (const line of log.split("\n")) {
    if (line === "commit") position -= 1;
    // The log is newest first; the latest time a file was added is the one that counts.
    else if (line && !order.has(line)) order.set(line, position);
  }
  return order;
}

/** Notes without a number, oldest merge first. Ties and builds without Git use the time the note was written. */
export function readNotes(root) {
  const directory = path.join(root, NOTES_DIR);
  if (!existsSync(directory)) return [];
  const notes = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => parseNote(`${NOTES_DIR}/${name}`, readFileSync(path.join(directory, name), "utf8")));
  return sortNotes(notes, mergeOrder(root));
}

function sortNotes(notes, order) {
  // A note that is not committed yet comes last.
  const position = ({ file }) => order.get(file) ?? (order.size > 0 ? 1 : 0);
  return notes.sort(
    (a, b) => position(a) - position(b) || a.created.localeCompare(b.created) || a.file.localeCompare(b.file)
  );
}

/** Adds each note as a numbered release on top of the history. */
export function numberNotes(history, notes) {
  const releases = [...history];
  for (const { bump, created, changes } of notes) {
    releases.unshift({ version: nextVersion(releases[0].version, bump), date: created.slice(0, 10), changes });
  }
  return releases;
}

/** The full release history of this checkout, newest first. The first entry is the ERP version. */
function readBaseline(root, ref) {
  const files = releaseGit(root, "ls-tree", "-r", "--name-only", ref, "--", NOTES_DIR)
    .split("\n")
    .filter((file) => /^release-notes\/[^/]+\.json$/.test(file));
  const notes = sortNotes(
    files.map((file) => parseNote(file, releaseGit(root, "show", `${ref}:${file}`))),
    mergeOrder(root, ref)
  );
  const history = JSON.parse(releaseGit(root, "show", `${ref}:${HISTORY_FILE}`));
  return { history: numberNotes(history, notes), notes };
}

export function readReleaseHistory(root, ref, { buildMode = false } = {}) {
  const anchorFile = path.join(root, LEDGER_ANCHOR);
  if (existsSync(anchorFile)) {
    const [anchor, floor = anchor] = readFileSync(anchorFile, "utf8").trim().split(/\s+/);
    return readReleaseLedger(root, anchor, floor, { HISTORY_FILE, parseNote, numberNotes, readBaseline }, ref, buildMode);
  }
  if (ref) return readBaseline(root, ref).history;
  return numberNotes(JSON.parse(readFileSync(path.join(root, HISTORY_FILE), "utf8")), readNotes(root));
}
