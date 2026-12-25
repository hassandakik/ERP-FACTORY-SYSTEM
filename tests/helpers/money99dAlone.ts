/** Replies of routes registered on their own, where each must hold its rule without the guards in front of the full app. */
import type { Express } from "express";
import { expect } from "vitest";

import { rowInserter } from "./insertRow";
import { routeAlone } from "./money99aRoute";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export type Method = "get" | "post" | "put" | "patch" | "delete";
/** request ("method /url"), body (null for none), expected status, expected message. */
export type AloneReply = [request: `${Method} ${string}`, body: object | null, status: number, message: string];

/** Sends each request to the registrar alone and compares every status and message at once. */
export async function repliesAlone(
  w: FactoryWorld,
  register: (app: Express) => void,
  replies: AloneReply[],
  session: Record<string, unknown> = {}
) {
  const got: string[] = [];
  for (const [line, body] of replies) {
    const [verb, url] = line.split(" ");
    const sent = routeAlone(w, register, session)[verb as Method](url);
    const res = await (body ? sent.send(body) : sent);
    got.push(`${line}: ${res.status} ${res.body.message ?? res.body.code ?? res.text.slice(0, 300)}`);
  }
  expect(got).toEqual(replies.map(([line, , status, message]) => `${line}: ${status} ${message}`));
}

/** A second company the signed-in user has no role in. */
export function strangerCompany(w: FactoryWorld, company_type = "erp") {
  const code = `${w.tag}X`;
  return rowInserter(w.one)("companies", { code, name: code, company_type, base_currency: "USD" });
}
