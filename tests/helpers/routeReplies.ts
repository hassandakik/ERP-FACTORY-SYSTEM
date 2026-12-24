/** Short calls and reply checks for tests that walk many routes of one family inside `withFactoryWorld`. */
import { expect } from "vitest";

import type { FactoryWorld } from "./rolledBackFactoryApp";

export type Method = "get" | "post" | "put" | "patch" | "delete";
/** method, url, body (null for none), expected status, expected message. */
export type Reply = [method: Method, url: string, body: object | null, status: number, message?: string | RegExp];

/** An id no fixture row can have, inside PostgreSQL's integer range. */
export const MISSING_ID = 2_147_481_900;

type Agent = Pick<FactoryWorld, "agent">;

export async function call({ agent }: Agent, method: Method, url: string, body: object | null = null) {
  const request = agent[method](url);
  return body ? request.send(body) : request;
}

/** Call a route that must succeed and return its JSON body. */
export async function ok(w: Agent, method: Method, url: string, body: object | null = null, status = 200) {
  const res = await call(w, method, url, body);
  expect(res.status, `${method} ${url}: ${res.text}`).toBe(status);
  return res.body;
}

/** Every listed call must answer with its status and message. */
export async function expectReplies(w: Agent, replies: Reply[]) {
  for (const [method, url, body, status, message] of replies) {
    const res = await call(w, method, url, body);
    const label = `${method} ${url} ${JSON.stringify(body)}: ${res.text}`;
    expect(res.status, label).toBe(status);
    if (message !== undefined) expect(res.body.message ?? res.body.error, label).toMatch(message);
  }
}

/** Record a confirmed dated factory rate (USD per one unit of the currency). */
export function factoryRate(w: FactoryWorld, currency: string, rate: string, from = "2020-01-01") {
  return w.q(
    `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source)
     VALUES ($1, $2, $3, $4, 'manual')`,
    [w.companyId, currency, rate, from]
  );
}
