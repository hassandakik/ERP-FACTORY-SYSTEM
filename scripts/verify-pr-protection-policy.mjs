#!/usr/bin/env node

import fs from "node:fs";
import { parse } from "yaml";

const policyPath = "config/pr-protection-policy.json";
const policy = JSON.parse(fs.readFileSync(policyPath, "utf8"));
const failures = [];
const workflows = new Map();

function read(path) {
  if (!fs.existsSync(path)) {
    failures.push(`Missing required protection-policy file: ${path}`);
    return "";
  }
  return fs.readFileSync(path, "utf8");
}

function workflow(file) {
  if (!workflows.has(file)) {
    try {
      const value = parse(read(file), { stringKeys: true, uniqueKeys: true });
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a workflow map");
      workflows.set(file, value);
    } catch (error) {
      failures.push(`${file}: invalid workflow YAML: ${error.message}`);
      workflows.set(file, {});
    }
  }
  return workflows.get(file);
}

function hasPrTrigger(value) {
  const trigger = value.on;
  return trigger === "pull_request" || (Array.isArray(trigger) ? trigger.includes("pull_request") :
    trigger != null && Object.hasOwn(trigger, "pull_request"));
}

function requirePrTrigger(value, label) {
  if (!hasPrTrigger(value)) {
    failures.push(`${label}: required PR producer does not declare pull_request`);
    return;
  }
  const options = value.on?.pull_request;
  if (options == null) return;
  if (typeof options !== "object" || Array.isArray(options)) {
    failures.push(`${label}: invalid pull_request configuration`);
    return;
  }
  for (const key of ["paths", "paths-ignore"]) {
    if (Object.hasOwn(options, key)) {
      failures.push(`${label}: required PR producer must not use a workflow path filter`);
    }
  }
  if (Object.hasOwn(options, "branches-ignore") || (options.branches !== undefined &&
    (!Array.isArray(options.branches) || !options.branches.includes(policy.targetBranch) ||
      options.branches.some((branch) => typeof branch !== "string" || branch.startsWith("!"))))) {
    failures.push(`${label}: required PR producer must explicitly include ${policy.targetBranch}`);
  }
  if (options.types !== undefined && (!Array.isArray(options.types) ||
    !["opened", "synchronize", "reopened"].every((event) => options.types.includes(event)))) {
    failures.push(`${label}: required PR producer must run when PRs open, synchronize, and reopen`);
  }
}

function requireContext(value, context, label) {
  const matches = Object.entries(value.jobs ?? {}).filter(([id, job]) => (job?.name ?? id) === context);
  if (matches.length !== 1) failures.push(`${label}: expected exactly one producer named ${context}, found ${matches.length}`);
}

const required = policy.requiredContexts ?? [];
const postMergeOnly = policy.postMergeOnlyContexts ?? [];
const retired = policy.retiredCompatibilityContexts ?? [];
const producers = policy.producers ?? {};

if (policy.schemaVersion !== 1) failures.push(`Unsupported protection policy schemaVersion: ${policy.schemaVersion}`);
if (policy.targetBranch !== "main") failures.push(`Protection policy targetBranch must be main, got ${policy.targetBranch}`);
if (policy.strictRequiredStatusChecks !== true) failures.push("Protection policy must remain strict.");

const requiredSet = new Set(required);
if (requiredSet.size !== required.length) failures.push("requiredContexts contains duplicates.");

for (const context of [...postMergeOnly, ...retired]) {
  if (requiredSet.has(context)) {
    failures.push(`Context must not be a required PR check: ${context}`);
  }
}

for (const context of required) {
  const workflowPath = producers[context];
  if (!workflowPath) {
    failures.push(`No producer mapped for required context: ${context}`);
    continue;
  }
  const value = workflow(workflowPath);
  requirePrTrigger(value, workflowPath);
  requireContext(value, context, workflowPath);
}

const releaseGovernance = workflow(".github/workflows/repo-maintenance.yml");
if (hasPrTrigger(releaseGovernance)) {
  failures.push("Release Governance must stay post-merge/scheduled, not a PR-required producer.");
}
requireContext(releaseGovernance, "Protect main and release path", "Release Governance");

const mainSmoke = workflow(".github/workflows/main-ci.yml");
if (hasPrTrigger(mainSmoke) || !mainSmoke.on?.push?.branches?.includes("main")) {
  failures.push("Main CI must run on main pushes and must not be a PR-required producer.");
}
requireContext(mainSmoke, "Main CI", "Main CI");

const mainCertification = workflow(".github/workflows/main-certification.yml");
if (hasPrTrigger(mainCertification)) {
  failures.push("Main Certification must certify merged main, not become a PR-required producer.");
}
if (mainCertification.name !== "Main Certification") failures.push("Main Certification workflow must retain its exact name.");

for (const [path, context] of [
  [".github/workflows/security.yml", "Analyze JavaScript / TypeScript"],
  [".github/workflows/security.yml", "Semgrep CE new-findings gate"],
  [".github/workflows/pr-checks.yml", "actionlint"],
  [".github/workflows/pr-checks.yml", "zizmor"],
]) {
  const value = workflow(path);
  requirePrTrigger(value, path);
  requireContext(value, context, path);
}

if (failures.length > 0) {
  console.error(`PR protection policy verification failed with ${failures.length} issue(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      status: "ok",
      targetBranch: policy.targetBranch,
      strictRequiredStatusChecks: policy.strictRequiredStatusChecks,
      requiredContexts: required,
      postMergeOnlyContexts: postMergeOnly,
      retiredCompatibilityContexts: retired,
    },
    null,
    2,
  ),
);
