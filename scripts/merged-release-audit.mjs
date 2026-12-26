#!/usr/bin/env node
// Read-only post-merge audit; runs by schedule even for [skip ci] merges.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { parseNote } from "./lib/releaseNotes.mjs";
import { reviewMergedReleaseFiles } from "./lib/merged-release-audit.mjs";

const repo = process.env.GITHUB_REPOSITORY;
const args = process.argv.slice(2);
const rollout = "2026-12-26T08:30:00.000Z";
const since = args.length ? args[1] : new Date(Math.max(Date.parse(rollout), Date.now() - 48 * 3600000)).toISOString();
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") ||
    (args.length && (args.length !== 2 || args[0] !== "--since")) ||
    !since || !Number.isFinite(Date.parse(since))) {
  throw new Error("Set GITHUB_REPOSITORY and optionally pass --since <ISO date>.");
}
const cutoff = new Date(since).toISOString();

function api(endpoint) {
  return JSON.parse(execFileSync("gh", ["api", endpoint], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }));
}

function recentMerged() {
  const found = [];
  for (let page = 1; ; page++) {
    const prs = api(`repos/${repo}/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100&page=${page}`);
    if (!prs.length) break;
    found.push(...prs.filter(({ merged_at }) => merged_at && Date.parse(merged_at) >= Date.parse(cutoff)));
    if (prs.length < 100 || Date.parse(prs.at(-1).updated_at) < Date.parse(cutoff)) break;
  }
  return found;
}

function review(pr) {
  const prefix = `repos/${repo}/pulls/${pr.number}`;
  const details = api(prefix);
  const files = [];
  for (let page = 1; ; page++) {
    const batch = api(`${prefix}/files?per_page=100&page=${page}`);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  if (files.length !== details.changed_files) {
    throw new Error(`File inventory incomplete: expected ${details.changed_files}, received ${files.length}.`);
  }
  const outcome = reviewMergedReleaseFiles(files);
  if (!outcome.ok) throw new Error(outcome.reason);
  if (outcome.kind === "note") {
    const sha = details.merge_commit_sha;
    if (!/^[a-f0-9]{40}$/.test(sha ?? "")) throw new Error("Exact merge commit unavailable.");
    const notePath = outcome.note.split("/").map(encodeURIComponent).join("/");
    const note = api(`repos/${repo}/contents/${notePath}?ref=${sha}`);
    if (note.encoding !== "base64") throw new Error("Release note content unavailable.");
    parseNote(outcome.note, Buffer.from(note.content, "base64").toString("utf8"));
  }
  return outcome.kind;
}

const prs = recentMerged();
const findings = [];
for (const pr of prs) {
  try { console.log(`PR #${pr.number}: valid ${review(pr)} manifest`); }
  catch (error) {
    const reason = String(error.message).replace(/[\r\n]/g, " ").slice(0, 500);
    findings.push(`PR #${pr.number} (merge ${pr.merge_commit_sha}): ${reason}`);
  }
}
const summary = [
  "## Merged release-note audit",
  `Checked ${prs.length} merged PRs since ${cutoff}; ${findings.length} require review.`,
  ...findings,
  "Read-only: no notes, versions or main commits were changed. Verify whether a missing PR is already represented before backfilling.",
].join("\n\n") + "\n";
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (findings.length) process.exitCode = 1;
