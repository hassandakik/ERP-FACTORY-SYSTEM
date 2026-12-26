import type { OutgoingHttpHeaders } from "node:http";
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

/** `form-action` also covers redirects, and consent ends on the AI client's own https page. */
export const CONSENT_POLICY = `${PAGE_POLICY}; form-action 'self' https:`;

/**
 * The consent page is written with `no-referrer` and `form-action 'self'`. A
 * real browser then posts it with `Origin: null`, which the connector refuses,
 * and blocks the redirect back to the AI client. Both are relaxed for this page
 * only. The exact Origin, session and one-time CSRF checks are unchanged.
 */
export function allowBrowserConsent(
  req: Pick<Request, "method">,
  res: Pick<Response, "writeHead">,
  next: NextFunction
) {
  if (req.method === "GET") {
    const write = res.writeHead.bind(res) as (status: number, headers?: OutgoingHttpHeaders) => Response;
    const patched = (status: number, headers: OutgoingHttpHeaders = {}) =>
      write(
        status,
        status === 200
          ? { ...headers, "referrer-policy": "same-origin", "content-security-policy": CONSENT_POLICY }
          : headers
      );
    res.writeHead = patched as Response["writeHead"];
  }
  next();
}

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
