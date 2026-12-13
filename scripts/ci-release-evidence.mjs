#!/usr/bin/env node
// Read-only release verification. This script never merges, deploys, edits a
// ruleset, publishes a status or reads/writes business records.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateLiveProtection } from "./ci-live-protection.mjs";

const SHA = /^[a-f0-9]{40}$/;
const finiteTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const githubRepo = (value) => String(value ?? "").replace(/\.git$/, "").replace(/\/$/, "").toLowerCase();

function latestActionCheck(checks, context, sha) {
  return (Array.isArray(checks) ? checks : [])
    .filter((check) => check.name === context && check.app?.slug === "github-actions" && check.head_sha === sha)
    .sort((a, b) => b.id - a.id)[0];
}

export function assessRelease(evidence, policy, { mode = "preflight", repository, serviceId } = {}) {
  const errors = [];
  const fail = (message) => errors.push(message);
  const sha = evidence?.sha;
  if (!["preflight", "postdeploy"].includes(mode)) fail("Invalid verification mode.");
  if (!SHA.test(sha ?? "") || evidence?.main?.commit?.sha !== sha) fail("Candidate is not the current exact main SHA.");
  if (evidence?.main?.protected !== true) fail("Main is not protected.");
  errors.push(...validateLiveProtection(evidence?.rules, policy));
  for (const type of ["pull_request", "non_fast_forward", "deletion"]) {
    if (!Array.isArray(evidence?.rules) || !evidence.rules.some((rule) => rule?.type === type))
      fail("Missing active main rule: " + type);
  }
  const pr = evidence?.pr;
  if (!pr?.merged_at || pr.base?.ref !== "main" || pr.merge_commit_sha !== sha || !SHA.test(pr.head?.sha ?? "")) {
    fail("Exact main SHA is not tied to a merged PR head.");
  }
  for (const context of policy?.requiredContexts ?? []) {
    const check = latestActionCheck(evidence?.prChecks, context, pr?.head?.sha);
    if (check?.status !== "completed" || check?.conclusion !== "success")
      fail("Required PR gate did not succeed: " + context);
    else if (!finiteTime(check.completed_at) || !finiteTime(pr?.merged_at) || Date.parse(check.completed_at) > Date.parse(pr.merged_at))
      fail("PR gate did not finish before merge: " + context);
  }
  const mainCheck = latestActionCheck(evidence?.mainChecks, "Main CI", sha);
  if (mainCheck?.status !== "completed" || mainCheck?.conclusion !== "success") fail("Exact-main smoke did not succeed.");
  const run = (Array.isArray(evidence?.certificationRuns) ? evidence.certificationRuns : [])
    .filter((item) => item.head_sha === sha && item.head_branch === "main" && item.event === "workflow_dispatch")
    .sort((a, b) => b.id - a.id)[0];
  const status = (Array.isArray(evidence?.mainStatuses) ? evidence.mainStatuses : [])
    .filter((item) => item.context === "Main Certification")
    .sort((a, b) => b.id - a.id)[0];
  if (run?.status !== "completed" || run?.conclusion !== "success" || status?.state !== "success" ||
      !finiteTime(status?.created_at) || !finiteTime(run?.created_at) ||
      Date.parse(status.created_at) < Date.parse(run.created_at) ||
      !status.target_url?.endsWith("/actions/runs/" + run.id)) {
    fail("Exact SHA lacks successful authoritative Main Certification evidence.");
  }

  const service = evidence?.service;
  if (!serviceId || service?.id !== serviceId || service?.branch !== "main" ||
      githubRepo(service?.repo) !== githubRepo("https://github.com/" + repository)) fail("Render service or repository identity mismatch.");
  if (service?.serviceDetails?.healthCheckPath !== "/api/health/ready") fail("Render readiness path is not configured.");
  // Current repository policy requires full manual Main Certification BEFORE
  // release. checksPass waits detected checks, not an undispatched workflow.
  if (service?.autoDeployTrigger !== "off") fail("Full manual certification policy requires Render Auto-Deploy Off.");
  if (service?.suspended !== "not_suspended") fail("Render service is suspended or unavailable.");

  if (mode === "postdeploy") {
    const deploy = evidence?.deploy;
    if (deploy?.status !== "live" || deploy?.commit?.id !== sha) fail("Render is not live on the exact certified SHA.");
    if (!finiteTime(deploy?.startedAt) || !finiteTime(status?.created_at) ||
        Date.parse(deploy.startedAt) < Date.parse(status.created_at)) fail("Render deployment started before authoritative certification.");
    if (!finiteTime(mainCheck?.completed_at) || !finiteTime(deploy?.startedAt) ||
        Date.parse(deploy.startedAt) < Date.parse(mainCheck.completed_at)) fail("Render deployment started before Main CI completed.");
    if (evidence?.readinessOk !== true || evidence?.dbStatus !== "ok") fail("Production readiness or database health is not verified.");
  }
  return { ok: errors.length === 0, mode, sha, pr: pr?.number ?? null, deploy: evidence?.deploy?.id ?? null, errors };
}

async function readJson(url, token) {
  const response = await fetch(url, {
    headers: token ? { Authorization: "Bearer " + token, Accept: "application/json" } : {},
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("Read-only API request failed: HTTP " + response.status + " " + new URL(url).pathname);
  return response.json();
}

async function pages(github, path, key) {
  const result = [];
  for (let page = 1; page <= 100; page++) {
    const value = await github(path + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + page);
    const items = key ? value[key] : value;
    if (!Array.isArray(items)) throw new Error("Invalid paginated response.");
    result.push(...items);
    if (items.length < 100) return result;
  }
  throw new Error("API pagination limit reached; evidence is incomplete.");
}

async function collectEvidence({ repository, serviceId, mode, sha, githubToken, renderToken }) {
  const github = (path) => readJson("https://api.github.com/repos/" + repository + path, githubToken);
  const render = (path) => readJson("https://api.render.com/v1/services/" + serviceId + path, renderToken);
  const [main, rules, prs, service, mainChecks, mainStatuses, certificationRuns] = await Promise.all([
    github("/branches/main"),
    pages(github, "/rules/branches/main"),
    pages(github, "/commits/" + sha + "/pulls"),
    render(""),
    pages(github, "/commits/" + sha + "/check-runs?filter=latest", "check_runs"),
    pages(github, "/commits/" + sha + "/statuses"),
    pages(github, "/actions/workflows/main-certification.yml/runs?head_sha=" + sha + "&branch=main&event=workflow_dispatch", "workflow_runs"),
  ]);
  const matching = prs.filter((pr) => pr.merged_at && pr.base?.ref === "main" && pr.merge_commit_sha === sha);
  const pr = matching.length === 1 ? await github("/pulls/" + matching[0].number) : null;
  const prChecks = SHA.test(pr?.head?.sha ?? "")
    ? await pages(github, "/commits/" + pr.head.sha + "/check-runs?filter=latest", "check_runs")
    : [];
  const evidence = { sha, main, rules, pr, prChecks, service, mainChecks, mainStatuses, certificationRuns };
  if (mode === "postdeploy") {
    const list = await render("/deploys?limit=20");
    if (!Array.isArray(list)) throw new Error("Invalid Render deployment response.");
    const live = list.map((entry) => entry.deploy ?? entry).filter((entry) => entry.status === "live");
    evidence.deploy = live.length === 1 ? live[0] : null;
    const origin = new URL(service.serviceDetails.url);
    if (origin.protocol !== "https:" || !origin.hostname.endsWith(".onrender.com")) throw new Error("Untrusted Render health endpoint.");
    const [ready, db] = await Promise.all([
      fetch(new URL("/api/health/ready", origin), { redirect: "error", signal: AbortSignal.timeout(20000) }),
      readJson(new URL("/api/health/db", origin).href),
    ]);
    evidence.readinessOk = ready.ok;
    evidence.dbStatus = db.status;
  }
  // Reject a candidate that moved while collecting evidence.
  evidence.main = await github("/branches/main");
  return evidence;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => !/^--(?:mode|sha|repo|service)=/.test(arg))) throw new Error("Unknown argument.");
  const get = (name) => args.find((arg) => arg.startsWith("--" + name + "="))?.split("=").slice(1).join("=");
  const mode = get("mode") ?? "preflight";
  const sha = get("sha");
  const repository = get("repo");
  const serviceId = get("service");
  if (!["preflight", "postdeploy"].includes(mode) || !SHA.test(sha ?? "") ||
      !/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !/^srv-[a-z0-9]+$/.test(serviceId ?? ""))
    throw new Error("Usage: node scripts/ci-release-evidence.mjs --mode=preflight|postdeploy --repo=owner/repo --sha=<40 hex> --service=srv-...");
  const githubToken = process.env.GH_TOKEN;
  const renderToken = process.env.RENDER_API_KEY;
  if (!githubToken || !renderToken) throw new Error("GH_TOKEN and RENDER_API_KEY must be available locally; do not commit them.");
  const policy = JSON.parse(readFileSync(new URL("../config/pr-protection-policy.json", import.meta.url), "utf8"));
  const evidence = await collectEvidence({ repository, serviceId, mode, sha, githubToken, renderToken });
  const report = assessRelease(evidence, policy, { repository, serviceId, mode });
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error("Release evidence verification failed:", error.message);
    process.exitCode = 2;
  });
}
