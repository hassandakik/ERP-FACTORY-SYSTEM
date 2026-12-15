import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const manifest = "client/src/lib/releaseHistory.json";
const history = JSON.parse(readFileSync(new URL(`../${manifest}`, import.meta.url), "utf8"));
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parts(version) {
  assert.match(version, semver, "Expected MAJOR.MINOR.PATCH");
  const numbers = version.split(".").map(Number);
  assert.ok(numbers.every(Number.isSafeInteger), "Version parts must be safe integers");
  return numbers;
}

function compare(a, b) {
  const left = parts(a);
  const right = parts(b);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function validate(entries) {
  assert.ok(Array.isArray(entries) && entries.length > 0, "Release history must not be empty");
  entries.forEach((entry, index) => {
    parts(entry.version);
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(entry.date).toISOString().slice(0, 10), entry.date, "Invalid release date");
    assert.ok(Array.isArray(entry.changes) && entry.changes.length > 0, "Release notes are required");
    assert.ok(entry.changes.every((note) => typeof note === "string" && note.trim()), "Empty release note");
    assert.equal(new Set(entry.changes).size, entry.changes.length, "Duplicate release note");
    if (index > 0) {
      assert.ok(compare(entries[index - 1].version, entry.version) > 0, "Versions must strictly decrease");
    }
  });
}

function validateBump(previous, next) {
  validate(next);
  if (!previous) {
    assert.equal(next.length, 1);
    assert.equal(next[0].version, "3.0.0", "Initial version must be 3.0.0");
    return;
  }
  validate(previous);
  assert.equal(next.length, previous.length + 1, "Prepend exactly one release entry per PR");
  assert.deepEqual(next.slice(1), previous, "Existing release history is immutable");
  const [major, minor, patch] = parts(previous[0].version);
  const allowed = [`${major}.${minor}.${patch + 1}`, `${major}.${minor + 1}.0`, `${major + 1}.0.0`];
  assert.ok(allowed.includes(next[0].version), `Bump the current main version: ${allowed.join(", ")}`);
}

test("release history is valid, ordered and contains change notes", () => validate(history));

test("version guard accepts one bump and rejects stale or rewritten history", () => {
  const baseline = [{ version: "3.0.0", date: "2026-12-14", changes: ["Initial release"] }];
  const entry = { version: "3.0.1", date: "2026-12-14", changes: ["Fix a bug"] };
  validateBump(null, baseline);
  validateBump(baseline, [entry, ...baseline]);
  validateBump(baseline, [{ ...entry, version: "3.1.0" }, ...baseline]);
  validateBump(baseline, [{ ...entry, version: "4.0.0" }, ...baseline]);
  assert.throws(() => validateBump(baseline, baseline));
  assert.throws(() => validateBump(baseline, [{ ...entry, version: "3.0.9" }, ...baseline]));
  assert.throws(() => validateBump(baseline, [entry, { ...baseline[0], changes: ["Rewritten"] }]));
  assert.throws(() => validateBump(baseline, [{ ...entry, changes: [] }, ...baseline]));
});

const base = process.env.RELEASE_BASE_SHA || process.env.BASE;
if (base) {
  test("PR increments the version exactly once from its main base", () => {
    assert.match(base, /^[0-9a-f]{40}$/, "Expected the exact main commit SHA");
    const git = (args) => execFileSync("git", args, { encoding: "utf8" }).trim();
    git(["rev-parse", "--verify", `${base}^{commit}`]);
    const exists = git(["ls-tree", base, "--", manifest]);
    const previous = exists ? JSON.parse(git(["show", `${base}:${manifest}`])) : null;
    validateBump(previous, history);
  });
}
