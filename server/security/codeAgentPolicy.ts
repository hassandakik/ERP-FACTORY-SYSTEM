/**
 * The in-app code agent can read the server's source, write files under the
 * working directory and push with a stored GitHub token. On a production host
 * that would let any company Admin or Owner change the running application, so
 * it is always off in production, regardless of feature flags.
 * Outside production it stays on unless CODE_AGENT_ENABLED=0.
 */
import type { NextFunction, Request, Response } from "express";

export function isCodeAgentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  return env.CODE_AGENT_ENABLED?.trim() !== "0";
}

export function requireCodeAgentEnabled(_req: Request, res: Response, next: NextFunction) {
  if (isCodeAgentEnabled()) return next();
  return res.status(403).json({
    message: "The code assistant is turned off on this server.",
    code: "CODE_AGENT_DISABLED",
  });
}
