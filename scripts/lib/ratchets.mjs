/**
 * ratchets.mjs
 *
 * The one reader and writer for config/ratchets.json. Every active one-way
 * ratchet keeps its baseline in a named section of that file; the audits and
 * tests that enforce them read their section through readRatchet(), and the
 * UPDATE_*=1 regeneration paths write it back through writeRatchet(), which
 * rewrites only that section and leaves the others byte-for-byte as they were.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const RATCHETS_PATH = path.join(projectRoot, "config/ratchets.json");

function readDocument() {
  return JSON.parse(fs.readFileSync(RATCHETS_PATH, "utf8"));
}

/** Every section name in config/ratchets.json. */
export function ratchetSections() {
  return Object.keys(readDocument().ratchets);
}

/** Returns one ratchet's section. Throws when the section does not exist, so a typo cannot read as "no baseline". */
export function readRatchet(name) {
  const sections = readDocument().ratchets;
  if (!Object.prototype.hasOwnProperty.call(sections, name)) {
    throw new Error(`config/ratchets.json has no "${name}" section.`);
  }
  return sections[name];
}

/** Replaces one ratchet's section and rewrites the file. Used only by the UPDATE_*=1 regeneration paths. */
export function writeRatchet(name, value) {
  const document = readDocument();
  if (!Object.prototype.hasOwnProperty.call(document.ratchets, name)) {
    throw new Error(`config/ratchets.json has no "${name}" section.`);
  }
  document.ratchets[name] = value;
  fs.writeFileSync(RATCHETS_PATH, `${JSON.stringify(document, null, 2)}\n`);
}
