// The rules of the new-company release check: what a brand-new company may not show.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NEW_COMPANIES, pageProblems } from "../scripts/lib/new-company-release.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const problems = (text, failedRequests = []) => pageProblems({ text, failedRequests });

test("an ordinary page of a new company passes", () => {
  assert.deepEqual(problems("Net Position $0.00 Partner's Profit"), []);
});

test("an owner's name, a missing figure, an empty page and a server error each fail", () => {
  for (const text of [
    "Hassan's Profit",
    "ربح حسن",
    "GC – LSHI",
    "Golden Coast setup",
    "Net Position: Unavailable",
    " ",
  ]) {
    assert.equal(problems(text).length, 1, text);
  }
  assert.deepEqual(problems("ok", ["500 /api/stats/net-profit"]), ["request failed: 500 /api/stats/net-profit"]);
});

test("every company type is checked, starting with the company that gets number 1", () => {
  assert.equal(NEW_COMPANIES[0].type, "erp");
  assert.deepEqual(NEW_COMPANIES.map(({ type }) => type).sort(), [
    "erp",
    "factory",
    "properties",
    "retail",
    "supplier_partner",
  ]);
});

test("every pull request and the local checks run it on a fresh database", () => {
  for (const file of [".github/workflows/pr-checks.yml", "scripts/run-local-pr-checks.sh"]) {
    assert.match(read(file), /verify-new-company-release\.mjs/, file);
  }
});
