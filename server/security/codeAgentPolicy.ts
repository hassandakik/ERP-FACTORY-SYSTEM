import type { NextFunction, Request, Response } from "express";

export function isCodeAgentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  // Workspace and repository administration never belongs on the public ERP server.
  return env.NODE_ENV !== "production";
}

export function requireCodeAgentEnabled(_req: Request, res: Response, next: NextFunction) {
  if (isCodeAgentEnabled()) return next();
  return res.status(403).json({
    message: "The code assistant is turned off on this server.",
    code: "CODE_AGENT_DISABLED",
  });
}
