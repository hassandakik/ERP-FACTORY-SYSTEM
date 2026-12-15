/**
 * The in-app code agent can read the server's source, write files under the
 * working directory and push with a stored GitHub token. On any reachable host
 * that would let a company Admin or Owner change the running application, so it
 * is always off in production, regardless of feature flags, and off everywhere
 * else too unless CODE_AGENT_ENABLED is explicitly turned on. Opt-in rather
 * than opt-out means a staging or preview deployment does not expose
 * file-write and GitHub-push to its Admins just because it is not production.
 */
import type { NextFunction, Request, Response } from "express";

export function isCodeAgentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  const flag = env.CODE_AGENT_ENABLED?.trim().toLowerCase();
  return flag === "1" || flag === "true";
}

export function requireCodeAgentEnabled(_req: Request, res: Response, next: NextFunction) {
  if (isCodeAgentEnabled()) return next();
  return res.status(403).json({
    message: "The code assistant is turned off on this server.",
    code: "CODE_AGENT_DISABLED",
  });
}
