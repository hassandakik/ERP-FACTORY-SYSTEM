import type { Request } from "express";

const legacyMutationPaths: Readonly<Record<string, readonly RegExp[]>> = {
  DELETE: [
    /^\/bales\/\d+$/,
    /^\/invoice-loading-sessions\/\d+\/bales\/\d+$/,
    /^\/customer-orders\/\d+\/bales\/\d+$/,
    /^\/daily-bale-scans\/\d+$/,
    /^\/ground-scan-items(\/\d+)?$/,
  ],
  PATCH: [/^\/bales\/\d+\/assign-worker$/, /^\/bales\/bulk-assign-worker$/, /^\/customer-orders\/\d+\/loading-note$/],
};

export function isFactoryMutationExempt(req: Request): boolean {
  // A verified custom deletion still passes its transaction's record-age and lifecycle checks.
  if (req.method === "DELETE" && req.customVerifiedDelete === true) return true;
  return legacyMutationPaths[req.method]?.some((pattern) => pattern.test(req.path)) ?? false;
}
