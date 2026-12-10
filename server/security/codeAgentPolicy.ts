/**
 * The in-app code agent can read the server's source, write files under the
 * working directory and push with a stored GitHub token. On a production host
 * that would let any company Admin or Owner change the running application, so
 * it is off in production unless the operator sets CODE_AGENT_ENABLED=1.
 * Outside production it stays on unless CODE_AGENT_ENABLED=0.
 */
import type { NextFunction, Request, Response } from "express";

export function isCodeAgentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = env.CODE_AGENT_ENABLED?.trim();
  if (flag === "1") return true;
  if (flag === "0") return false;
  return env.NODE_ENV !== "production";
}

export function requireCodeAgentEnabled(_req: Request, res: Response, next: NextFunction) {
  if (isCodeAgentEnabled()) return next();
  return res.status(403).json({
    message: "The code assistant is turned off on this server.",
    code: "CODE_AGENT_DISABLED",
  });
}
