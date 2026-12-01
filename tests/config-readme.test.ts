/**
 * config/README.md is the index of config/: every file in the directory and
 * every section of config/ratchets.json needs a row saying what it is and when
 * it can be removed. Adding a file or a ratchet without one fails here, which
 * is what keeps config/ from growing back into a pile of finished baselines.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ratchetSections } from "../scripts/lib/ratchets.mjs";
import { RATCHET_CHECKS } from "../scripts/run-ratchets.mjs";

const configDir = path.join(process.cwd(), "config");
const readme = fs.readFileSync(path.join(configDir, "README.md"), "utf8");

interface Row {
  name: string;
  description: string;
  removal: string;
}

/** Rows of the first markdown table under `## <heading>`, keyed by the backticked first cell. */
function tableRows(heading: string): Row[] {
  const start = readme.indexOf(`## ${heading}`);
  if (start < 0) return [];
  const next = readme.indexOf("\n## ", start + 1);
  const section = readme.slice(start, next < 0 ? undefined : next);
  return section
    .split("\n")
    .filter((line) => /^\|\s*`[^`]+`\s*\|/.test(line))
    .map((line) => {
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      return { name: cells[0].replace(/`/g, ""), description: cells[1] ?? "", removal: cells[cells.length - 1] ?? "" };
    });
}

describe("config/README.md", () => {
  const files = tableRows("Files");
  const sections = tableRows("Sections of ratchets.json");

  it("lists every file in config/ with a description and a removal condition", () => {
    const onDisk = fs
      .readdirSync(configDir)
      .filter((name) => name !== "README.md")
      .sort();
    const listed = new Set(files.map((row) => row.name));
    expect(
      onDisk.filter((name) => !listed.has(name)),
      "Add a row to the Files table in config/README.md"
    ).toEqual([]);
    expect(
      files.filter((row) => !onDisk.includes(row.name)).map((row) => row.name),
      "config/README.md lists files that no longer exist"
    ).toEqual([]);
    for (const row of files) {
      expect(row.description.length, `${row.name}: say what the file is`).toBeGreaterThan(20);
      expect(row.removal.length, `${row.name}: state when the file can be removed`).toBeGreaterThan(10);
    }
  });

  it("keeps config/ under ten files", () => {
    // Ratchet: lower this when a file leaves config/, never raise it. A new
    // file goes into ratchets.json as a section or beside its only reader.
    const MAX_CONFIG_FILES = 9;
    const onDisk = fs.readdirSync(configDir).filter((name) => name !== "README.md");
    expect(onDisk.length, `config/ holds ${onDisk.length} files: ${onDisk.join(", ")}`).toBeLessThanOrEqual(
      MAX_CONFIG_FILES
    );
  });

  it("lists every section of config/ratchets.json with a removal condition", () => {
    const actual = ratchetSections().sort();
    expect(sections.map((row) => row.name).sort()).toEqual(actual);
    for (const row of sections) {
      expect(row.description.length, `${row.name}: say what the ratchet guards`).toBeGreaterThan(20);
      expect(row.removal.length, `${row.name}: state when the ratchet can be removed`).toBeGreaterThan(10);
    }
  });

  it("gives every ratchet a check in npm run audit:ratchets", () => {
    expect(Object.keys(RATCHET_CHECKS).sort()).toEqual(ratchetSections().sort());
  });
});
