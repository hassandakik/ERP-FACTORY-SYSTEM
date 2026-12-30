import type { Test } from "supertest";
import { expect } from "vitest";

interface TransferAgent {
  post(path: string): Test;
}

/** Sends a transfer that leaves its source short and returns the code the server wants before it posts it. */
export async function shortageConfirmation(agent: TransferAgent, path: string, body: object): Promise<string> {
  const refused = await agent.post(path).send(body);
  expect(refused.status, refused.text).toBe(409);
  expect(refused.body.code).toBe("TRANSFER_CONFIRM_SHORTAGE");
  return refused.body.confirmation;
}

/** Posts a transfer that leaves its source short the way a user does: refused first, then confirmed. */
export async function postConfirmedTransfer(agent: TransferAgent, path: string, body: object) {
  const confirmation = await shortageConfirmation(agent, path, body);
  return agent.post(path).set("X-Transfer-Confirmation", confirmation).send(body);
}
