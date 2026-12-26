#!/usr/bin/env node
/**
 * Release notes for pull requests. See release-notes/README.md.
 *
 *   npm run release:note -- <patch|minor|major> "note" ["note" ...]
 *   npm run release:version
 *   npm run release:fold
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { HISTORY_FILE, NOTES_DIR, parseNote, readNotes, readReleaseHistory } from "./lib/releaseNotes.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [action, ...args] = process.argv.slice(2);

function add([bump, ...changes]) {
  const created = new Date().toISOString();
  const words = (changes[0] ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  // The random part keeps two pull requests from ever choosing the same file name.
  const name = [created.slice(0, 10), ...words.slice(0, 5), randomBytes(3).toString("hex")].join("-");
  const file = `${NOTES_DIR}/${name}.json`;
  const text = `${JSON.stringify({ bump, created, changes }, null, 2)}\n`;
  parseNote(file, text);
  mkdirSync(path.join(root, NOTES_DIR), { recursive: true });
  writeFileSync(path.join(root, file), text);
  console.log(`Added ${file}. Commit it with your change.`);
}

function fold() {
  const notes = readNotes(root);
  const history = readReleaseHistory(root);
  const existing = JSON.parse(readFileSync(path.join(root, HISTORY_FILE), "utf8"));
  if (JSON.stringify(history) === JSON.stringify(existing)) return console.log("There are no releases to fold.");
  writeFileSync(path.join(root, HISTORY_FILE), `${JSON.stringify(history, null, 2)}\n`);
  for (const { file } of notes) rmSync(path.join(root, file));
  console.log(`Folded ${history.length - existing.length} release(s) into ${HISTORY_FILE}. The version stays ${history[0].version}.`);
}

const actions = { add, fold, version: () => console.log(readReleaseHistory(root)[0].version) };

try {
  if (!actions[action]) throw new Error("Use release:note, release:version or release:fold.");
  actions[action](args);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
