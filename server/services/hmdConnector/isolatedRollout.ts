import type { Request, Response } from "express";
import { createIsolatedHmdHost, type IsolatedHostConfig } from "./isolatedHost";
import { selectedRules, type Rule } from "./isolatedRegistry";

export type PilotStage = "observe" | "reads" | "ordinary" | "sensitive";
const stopReasons = ["operator", "scope", "audit", "balance", "duplicate", "latency", "errors"] as const;
type StopReason = (typeof stopReasons)[number];

function viewOnly(rule: Rule) {
  return rule.risk === "read" && rule.requires === "view" && rule.action === "view" && !rule.id.endsWith(".preview");
}
export function reviewPilot(stage: PilotStage, grants: IsolatedHostConfig["grants"]) {
  const companies = new Set(grants.map((g) => g.companyId));
  const rules = selectedRules(grants);
  if (!["observe", "reads", "ordinary", "sensitive"].includes(stage) || !rules.size) throw Error("pilot_stage");
  if (stage === "observe" && companies.size !== 1) throw Error("pilot_scope");
  for (const rule of rules.values()) {
    if (rule.risk === "sensitive" && stage !== "sensitive") throw Error("pilot_approval");
    if (["observe", "reads"].includes(stage)) {
      if (!viewOnly(rule)) throw Error("pilot_read");
    }
  }
  return { companies: companies.size, operations: rules.size };
}

// Test-only, no listener. A stopped instance cannot be restarted by toggling enabled.
export function createPilot(config: IsolatedHostConfig, stage: PilotStage) {
  const scope = reviewPilot(stage, config.grants);
  let stopped: StopReason | null = null;
  const stop = (reason: StopReason) => {
    stopped ??= stopReasons.includes(reason) ? reason : "operator";
  };
  const enabled = config.enabled;
  const host = createIsolatedHmdHost({ ...config, enabled: () => stopped === null && enabled() === true });
  const counts = { completed: 0, denied: 0, throttled: 0, serverErrors: 0, maxMs: 0 };
  function handler(req: Request, res: Response, next?: () => void) {
    const start = performance.now();
    res.once("finish", () => {
      counts.completed++;
      if (res.statusCode === 401 || res.statusCode === 403) counts.denied++;
      if (res.statusCode === 429) counts.throttled++;
      if (res.statusCode >= 500) counts.serverErrors++;
      counts.maxMs = Math.max(counts.maxMs, Math.ceil(performance.now() - start));
    });
    if (stopped !== null) {
      res.set("Cache-Control", "no-store").sendStatus(503);
      return;
    }
    return host.handler(req, res, next);
  }
  return Object.freeze({
    handler,
    toolCount: host.toolCount,
    administration: host.administration,
    stop,
    snapshot: () => Object.freeze({ stage, ...scope, ...counts, stopped }),
    close: () => {
      stop("operator");
      return host.close();
    },
  });
}
