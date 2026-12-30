import pg from "pg";
import { expect, it } from "vitest";

import { stopDatabase } from "./helpers/databaseOutage";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("does not count a statement an earlier request left behind", async () => {
  const query = async (_text: string) => {
    await wait(30);
    return { rows: [] };
  };
  // Never connected: every statement is answered by the stand-in above.
  const client = Object.assign(new pg.Client(), { query, release: () => undefined });
  const database = stopDatabase({ client });

  await database.newRequest();
  // The earlier route has answered, but still reads data once its access check returns.
  const leftBehind = client.query("select 1").then(() => client.query("select * from stock_items"));
  const outcome = expect(leftBehind).rejects.toThrow("not answering");

  await database.newRequest();
  await wait(60);
  await outcome;
  expect(database.refused()).toBe(0);

  await expect(client.query("select * from stock_items")).rejects.toThrow("not answering");
  expect(database.refused()).toBe(1);
  database.restore();
});

it("answers the timed system-offline check, and refuses every other setting", async () => {
  const query = async (_text: string, _values: string[]) => ({ rows: [] });
  const client = Object.assign(new pg.Client(), { query, release: () => undefined });
  const database = stopDatabase({ client });
  const readSetting = (key: string) => client.query("SELECT value FROM system_settings WHERE key = $1", [key]);

  await expect(readSetting("global_system_offline_until")).resolves.toEqual({ rows: [] });
  expect(database.refused()).toBe(0);
  await expect(readSetting("another_setting")).rejects.toThrow("not answering");
  expect(database.refused()).toBe(1);
  database.restore();
});
