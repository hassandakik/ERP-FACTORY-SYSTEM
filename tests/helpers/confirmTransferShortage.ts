/**
 * Interactive stock transfers ask before posting below zero source stock: the
 * first request answers 409 with a confirmation, and only the same request sent
 * again with it is posted. These helpers play the person who confirms.
 */
import { expect } from "vitest";
import type { Response, Test } from "supertest";

type Agent = { post(url: string): Test };

/** Send the request once, check that it asks, and return the confirmation it offers. */
export async function askForShortage(agent: Agent, url: string, body: object): Promise<string> {
  const asked = await agent.post(url).send(body);
  expect([asked.status, asked.body.code], asked.text).toEqual([409, "TRANSFER_CONFIRM_SHORTAGE"]);
  return asked.body.confirmation;
}

export async function postConfirmedShortage(agent: Agent, url: string, body: object): Promise<Response> {
  const confirmation = await askForShortage(agent, url, body);
  return agent.post(url).set("X-Transfer-Confirmation", confirmation).send(body);
}
