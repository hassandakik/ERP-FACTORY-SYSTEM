import type { NextFunction, Request, Response } from "express";

const PROXY_HEADER = /^(?:x-forwarded-|x-real-ip$|x-request-|cf-|cdn-|true-client-ip$|forwarded$|via$|render-|rndr-)/i;

/**
 * The connector refuses a request that repeats a header. Hosting proxies add
 * and repeat their own, so those are dropped before it reads the request. It
 * never uses them. A repeated header sent by the client is still refused.
 */
export function dropProxyHeaders(req: Pick<Request, "rawHeaders">, _res: unknown, next: NextFunction) {
  const kept: string[] = [];
  for (let i = 0; i + 1 < req.rawHeaders.length; i += 2)
    if (!PROXY_HEADER.test(req.rawHeaders[i])) kept.push(req.rawHeaders[i], req.rawHeaders[i + 1]);
  req.rawHeaders = kept;
  next();
}

const PAGE_POLICY = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export function pageHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set({
    "Cache-Control": "no-store",
    "Content-Security-Policy": `${PAGE_POLICY}; form-action 'self'`,
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Strict-Transport-Security": "max-age=31536000",
  });
  next();
}
