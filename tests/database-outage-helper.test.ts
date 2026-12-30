import pg from "pg";
import { expect, it } from "vitest";

import { runWithAuditActor } from "../server/services/audit/auditActorContext";
import { stopDatabase } from "./helpers/databaseOutage";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const inRequest = <T>(work: () => T) =>
  runWithAuditActor({ actorId: "1", actorName: "tester", requestId: "r-1" }, work);

function stoppedClient() {
  const query = async (_text: string) => {
    await wait(30);
    return { rows: [] };
  };
  // Never connected: every statement is answered by the stand-in above.
  const client = Object.assign(new pg.Client(), { query, release: () => undefined });
  return { client, database: stopDatabase({ client }) };
}

it("does not count a statement an earlier request left behind", async () => {
  const { client, database } = stoppedClient();

  await database.newRequest();
  // The earlier route has answered, but still reads data once its access check returns.
  const leftBehind = inRequest(() => client.query("select 1").then(() => client.query("select * from stock_items")));
  const outcome = expect(leftBehind).rejects.toThrow("not answering");

  await database.newRequest();
  await wait(60);
  await outcome;
  expect(database.refused()).toBe(0);

  await expect(inRequest(() => client.query("select * from stock_items"))).rejects.toThrow("not answering");
  expect(database.refused()).toBe(1);
  database.restore();
});

it("refuses a timer job's statement without charging it to the running request", async () => {
  const { client, database } = stoppedClient();
  await expect(client.query("delete from user_presence")).rejects.toThrow("not answering");
  expect(database.refused()).toBe(0);
  database.restore();
});
