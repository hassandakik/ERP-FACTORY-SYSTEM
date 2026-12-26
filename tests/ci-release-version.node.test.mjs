import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  HISTORY_FILE,
  NOTES_DIR,
  nextVersion,
  numberNotes,
  parseNote,
  readNotes,
  readReleaseHistory,
} from "../scripts/lib/releaseNotes.mjs";
import { readTestReleaseHistory } from "../scripts/lib/testReleaseHistory.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const HOW = 'Add one with: npm run release:note -- patch "What changed." See release-notes/README.md.';

function compare(a, b) {
  const [left, right] = [a, b].map((version) => version.split(".").map(Number));
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function validate(entries) {
  assert.ok(Array.isArray(entries) && entries.length > 0, "Release history must not be empty");
  entries.forEach((entry, index) => {
    assert.match(entry.version, semver, "Expected MAJOR.MINOR.PATCH");
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(entry.date).toISOString().slice(0, 10), entry.date, "Invalid release date");
    assert.ok(Array.isArray(entry.changes) && entry.changes.length > 0, "Release notes are required");
    assert.ok(
      entry.changes.every((note) => typeof note === "string" && note.trim()),
      "Empty release note"
    );
    assert.equal(new Set(entry.changes).size, entry.changes.length, "Duplicate release note");
    if (index > 0) {
      assert.ok(compare(entries[index - 1].version, entry.version) > 0, "Versions must strictly decrease");
    }
  });
}

/**
 * What a pull request may do: add exactly one note, or fold the merged notes
 * into the history. `removed` holds the parsed notes the pull request deletes.
 */
function validateChange({ before, after, added, edited, removed }) {
  assert.deepEqual(edited, [], "Do not edit a release note that is already on main");
  if (removed.length > 0) {
    assert.deepEqual(added, [], "Fold release notes in a pull request of their own");
    assert.equal(after.length, before.length + removed.length, "Folding must keep every release note");
    assert.deepEqual(after.slice(removed.length), before, "Existing release history is immutable");
    const texts = (items) => items.map(({ changes }) => JSON.stringify(changes)).sort();
    assert.deepEqual(texts(after.slice(0, removed.length)), texts(removed), "Folding must not change a note");
    return;
  }
  assert.deepEqual(after, before, `Do not edit ${HISTORY_FILE}; the build adds the number. ${HOW}`);
  assert.equal(added.length, 1, `A pull request needs exactly one new file in ${NOTES_DIR}/. ${HOW}`);
}

test("release history and notes are valid and ordered", () => validate(readTestReleaseHistory(root)));

test("notes get the next number in order", () => {
  const history = [{ version: "3.4.5", date: "2026-12-01", changes: ["Old"] }];
  const note = (bump, text) => ({ bump, created: "2026-12-02T00:00:00.000Z", changes: [text] });
  const releases = numberNotes(history, [note("patch", "A"), note("minor", "B"), note("patch", "C")]);
  assert.deepEqual(
    releases.map(({ version }) => version),
    ["3.5.1", "3.5.0", "3.4.6", "3.4.5"]
  );
  assert.equal(nextVersion("3.5.1", "major"), "4.0.0");
  validate(releases);
});

test("a broken note says what is wrong", () => {
  const good = { bump: "patch", created: "2026-12-02T00:00:00.000Z", changes: ["A"] };
  const parse = (change) => () => parseNote("release-notes/x.json", JSON.stringify({ ...good, ...change }));
  assert.doesNotThrow(parse({}));
  assert.throws(parse({ bump: "fix" }), /x\.json: "bump"/);
  assert.throws(parse({ created: "yesterday" }), /"created"/);
  assert.throws(parse({ changes: [] }), /at least one/);
  assert.throws(parse({ changes: [" "] }), /empty/);
  assert.throws(parse({ changes: ["A", "A"] }), /repeats/);
  assert.throws(() => parseNote("release-notes/x.json", "{"), /not valid JSON/);
});

test("merge order decides the number, and builds without Git still work", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "release-notes-"));
  try {
    const git = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
        cwd: directory,
        stdio: "pipe",
      });
    const put = (file, value) => {
      mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
      writeFileSync(path.join(directory, file), JSON.stringify(value));
    };
    const merge = (name, bump, created) => {
      git("checkout", "-q", "-b", name, "start");
      put(`${NOTES_DIR}/${name}.json`, { bump, created, changes: [name] });
      git("add", ".");
      git("commit", "-qm", name);
      git("checkout", "-q", "main");
    };
    const releases = () => readReleaseHistory(directory).map(({ version, changes }) => `${version} ${changes[0]}`);

    git("init", "-q", "-b", "main");
    put(HISTORY_FILE, [{ version: "1.0.0", date: "2026-12-01", changes: ["First"] }]);
    git("add", ".");
    git("commit", "-qm", "start");
    git("tag", "start");
    // Two branches from the same main. The one written first is merged last.
    merge("early", "patch", "2026-12-02T00:00:00.000Z");
    merge("late", "minor", "2026-12-03T00:00:00.000Z");
    git("merge", "-q", "--no-ff", "--no-edit", "late");
    assert.deepEqual(releases(), ["1.1.0 late", "1.0.0 First"]);
    git("merge", "-q", "--no-ff", "--no-edit", "early");
    assert.deepEqual(releases(), ["1.1.1 early", "1.1.0 late", "1.0.0 First"]);

    rmSync(path.join(directory, ".git"), { recursive: true, force: true });
    assert.deepEqual(releases(), ["1.1.0 late", "1.0.1 early", "1.0.0 First"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("main ledger automatically numbers missing notes, preserves actual merge order and folds without duplicates", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "release-ledger-"));
  const clone = mkdtempSync(path.join(os.tmpdir(), "release-ledger-shallow-"));
  try {
    const git = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
        cwd: directory,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    const put = (file, value) => {
      mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
      writeFileSync(path.join(directory, file), typeof value === "string" ? value : JSON.stringify(value));
    };
    const commit = (message) => {
      git("add", "-A");
      git("commit", "-qm", message);
      return git("rev-parse", "HEAD");
    };
    const note = (file, bump, created, change) =>
      put(`${NOTES_DIR}/${file}.json`, { bump, created, changes: [change] });
    const releases = () => readReleaseHistory(directory);
    git("init", "-q", "-b", "main");
    put(HISTORY_FILE, [{ version: "1.0.0", date: "2026-12-01", changes: ["Initial"] }]);
    commit("Versioning starts");
    const floor = commitNote("first", "patch", "2026-12-03T00:00:00.000Z", "Merged first");
    const baseline = commitNote("second", "minor", "2026-12-02T00:00:00.000Z", "Merged second");
    function commitNote(file, bump, created, change) {
      note(file, bump, created, change);
      return commit(change);
    }
    put(`${NOTES_DIR}/ledger-anchor.txt`, baseline + "\n" + floor + "\n");
    note("automation", "patch", "2026-12-01T00:00:00.000Z", "Automatic versioning");
    commit("Automatic versioning (#10) [skip ci]");
    assert.deepEqual(
      releases().map(({ version, changes }) => [version, changes[0]]),
      [
        ["1.1.1", "Automatic versioning"],
        ["1.1.0", "Merged second"],
        ["1.0.1", "Merged first"],
        ["1.0.0", "Initial"],
      ]
    );
    put("small.txt", "small correction");
    commit("Fix small screen (#11) [skip ci]");
    assert.equal(releases()[0].version, "1.1.2");
    assert.match(releases()[0].changes[0], /Fix small screen \(PR #11; automatic release note\)/);
    git("checkout", "-qb", "feature");
    put("feature.txt", "first");
    commit("Work in progress");
    note("feature", "minor", "2026-12-01T00:00:00.000Z", "New feature");
    commit("Complete feature");
    // The branch preview and its eventual normal merge both count one PR.
    assert.equal(releases()[0].version, "1.2.0");
    git("checkout", "-q", "main");
    git("merge", "--no-ff", "-m", "Merge pull request #12 from feature", "-m", "New feature", "feature");
    assert.equal(releases()[0].version, "1.2.0");
    assert.equal(releases()[0].changes[0], "New feature");
    const beforeFold = releases();
    put(HISTORY_FILE, beforeFold);
    for (const { file } of readNotes(directory)) rmSync(path.join(directory, file));
    commit("Fold release notes");
    assert.deepEqual(releases(), beforeFold);
    put("another.txt", "another correction");
    commit("Second tiny fix (#13)");
    assert.equal(releases()[0].version, "1.2.1");
    assert.match(releases()[0].changes[0], /Second tiny fix/);

    // A shallow deployment must retrieve the actual order instead of using
    // the timestamps written on the note files.
    execFileSync("git", ["clone", "-q", "--depth=1", `file://${directory}`, clone], { stdio: "pipe" });
    assert.deepEqual(readReleaseHistory(clone), releases());

    // A fold of automatic-only notes must not create or drop a version.
    const automaticOnly = releases();
    put(HISTORY_FILE, automaticOnly);
    commit("Fold automatic note");
    assert.deepEqual(releases(), automaticOnly);

    put(HISTORY_FILE, automaticOnly.slice(1));
    commit("Invalid edit");
    assert.throws(() => releases(), /Invalid release history fold\/edit/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(clone, { recursive: true, force: true });
  }
});

test("a detached one-commit Render checkout can recover exact release notes with no origin", () => {
  const repo = mkdtempSync(path.join(os.tmpdir(), "release-checkpoint-"));
  const shallow = mkdtempSync(path.join(os.tmpdir(), "release-checkpoint-shallow-"));
  const git = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const put = (file, value) => {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    writeFileSync(path.join(repo, file), typeof value === "string" ? value : JSON.stringify(value));
  };
  const commit = (message) => {
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", message);
    return git(repo, "rev-parse", "HEAD");
  };
  try {
    git(repo, "init", "-q", "-b", "main");
    const initial = [{ version: "3.0.0", date: "2026-12-14", changes: ["Initial"] }];
    put(HISTORY_FILE, initial);
    const floor = commit("Start");
    const oldFile = "release-notes/earlier.json";
    put(oldFile, { bump: "minor", created: "2026-12-26T11:00:00.000Z", changes: ["Earlier merge"] });
    const anchor = commit("Earlier merge");
    const expected = readReleaseHistory(repo);
    put("release-notes/ledger-anchor.txt", anchor + "\n" + floor + "\n");
    put("release-notes/ledger-checkpoint.data", {
      anchor,
      history: expected,
      numberedHistoryBlob: git(repo, "rev-parse", `HEAD:${HISTORY_FILE}`),
      pending: { [oldFile]: git(repo, "rev-parse", `HEAD:${oldFile}`) },
    });
    put("release-notes/recovery.json", {
      bump: "patch",
      created: "2026-12-25T00:00:00.000Z",
      changes: ["Latest merge"],
    });
    commit("Latest merge (#20)");
    git(repo, "clone", "-q", "--depth=1", `file://${repo}`, shallow);
    git(shallow, "checkout", "-q", "--detach", "HEAD");
    git(shallow, "remote", "remove", "origin");
    assert.equal(git(shallow, "rev-parse", "--is-shallow-repository"), "true");
    const history = readReleaseHistory(shallow);
    assert.equal(history[0].version, "3.1.1");
    assert.deepEqual(history[0].changes, ["Latest merge"]);
    assert.deepEqual(history.slice(1), expected);
    assert.deepEqual(history, readReleaseHistory(repo));
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(shallow, { recursive: true, force: true });
  }
});

test("the guard accepts one note or a clean fold, and nothing else", () => {
  const before = [{ version: "3.0.0", date: "2026-12-14", changes: ["Initial release"] }];
  const numbered = { version: "3.0.1", date: "2026-12-14", changes: ["Fix a bug"] };
  const one = { before, after: before, added: ["release-notes/a.json"], edited: [], removed: [] };
  validateChange(one);
  assert.throws(() => validateChange({ ...one, added: [] }), /exactly one new file/);
  assert.throws(() => validateChange({ ...one, added: ["a", "b"] }), /exactly one new file/);
  assert.throws(() => validateChange({ ...one, after: [numbered, ...before] }), /Do not edit/);
  assert.throws(() => validateChange({ ...one, edited: ["release-notes/b.json"] }), /already on main/);

  const fold = { ...one, after: [numbered, ...before], added: [], removed: [{ changes: ["Fix a bug"] }] };
  validateChange(fold);
  assert.throws(() => validateChange({ ...fold, after: before }), /keep every/);
  assert.throws(() => validateChange({ ...fold, removed: [{ changes: ["Other"] }] }), /must not change/);
  assert.throws(() => validateChange({ ...fold, added: ["a"] }), /of their own/);
});

const base = process.env.RELEASE_BASE_SHA || process.env.BASE;
if (base) {
  test("this pull request adds exactly one release note", () => {
    assert.match(base, /^[0-9a-f]{40}$/, "Expected the exact main commit SHA");
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    const changed = git("diff", "--name-status", "--no-renames", base, "--", `${NOTES_DIR}/*.json`)
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t"));
    const files = (status) => changed.filter(([found]) => found === status).map(([, file]) => file);
    const before = JSON.parse(git("show", `${base}:${HISTORY_FILE}`));
    const after = JSON.parse(readFileSync(path.join(root, HISTORY_FILE), "utf8"));
    const anchorPath = path.join(root, NOTES_DIR, "ledger-anchor.txt");
    if (JSON.stringify(before) !== JSON.stringify(after) && existsSync(anchorPath)) {
      // A fold may now include automatically generated entries, which have no
      // note file to delete. Verify the exact numbered history of the base.
      const expected = readReleaseHistory(root, base);
      assert.deepEqual(after, expected, "Fold must preserve every explicit and automatic release");
      const changedPaths = git("diff", "--name-only", base, "--").trim().split("\n");
      const deleted = files("D").sort();
      const expectedDeletes = git("ls-tree", "-r", "--name-only", base, "--", NOTES_DIR)
        .split("\n")
        .filter((file) => /^release-notes\/[^/]+\.json$/.test(file))
        .sort();
      assert.deepEqual(deleted, expectedDeletes, "Fold must remove exactly the pending explicit notes");
      assert.deepEqual(changedPaths.sort(), [HISTORY_FILE, ...deleted].sort(), "Fold must not include other changes");
    } else {
      validateChange({
        before,
        after,
        added: files("A"),
        edited: files("M"),
        removed: files("D").map((file) => parseNote(file, git("show", `${base}:${file}`))),
      });
    }
  });
}
