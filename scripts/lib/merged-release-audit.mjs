import { HISTORY_FILE, NOTES_DIR } from "./releaseNotes.mjs";

const isNote = (path) => typeof path === "string" && path.startsWith(NOTES_DIR + "/") &&
  /^[^/]+\.json$/.test(path.slice(NOTES_DIR.length + 1));

export function reviewMergedReleaseFiles(files) {
  const notes = files.filter(({ filename, previous_filename }) => isNote(filename) || isNote(previous_filename));
  const history = files.filter(({ filename, previous_filename }) => filename === HISTORY_FILE || previous_filename === HISTORY_FILE);
  const removed = notes.filter(({ status }) => status === "removed");
  if (removed.length && removed.length === notes.length && history.length === 1 &&
      history[0].status === "modified" && files.length === removed.length + 1) {
    return { ok: true, kind: "fold" };
  }
  if (notes.length === 1 && notes[0].status === "added" && isNote(notes[0].filename) && !history.length) {
    return { ok: true, kind: "note", note: notes[0].filename };
  }
  return { ok: false, reason: "Expected exactly one new release note, no history edits, or a dedicated fold. Review this PR once before backfill; do not invent a second version." };
}
