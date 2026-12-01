/**
 * The legacy Supplier Partner setup (POST /api/sp/setup) creates its accounts
 * once, even when the company already has an unrelated account using one of
 * its names or codes: the new account takes a distinct name and code, and a
 * second run creates nothing.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { SP_ACCOUNTS } from "../server/routes/sp/spHelpers";

describe("legacy Supplier Partner setup", () => {
  it("works around existing names and codes and is idempotent", async () => {
    await withFactoryWorld(async (world) => {
      await world.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [world.companyId]);
      const [first] = SP_ACCOUNTS;
      // An unrelated account (no SP sub type) already owns the first account's name and code.
      await world.q(`INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, 'Asset')`, [
        world.companyId,
        first.code,
        first.name,
      ]);
      let key = 0;
      const setup = () =>
        world.agent
          .post("/api/sp/setup")
          .send({ confirmation: "CHANGE SP SETUP", reason: "Legacy setup run", idempotencyKey: `legacy-${++key}` });

      const created = await setup();
      expect(created.status, created.text).toBe(200);
      const [provisioned] = await world.q(
        `SELECT code, name FROM ledger_accounts WHERE company_id = $1 AND sub_type = $2 AND deleted_at IS NULL`,
        [world.companyId, first.subType]
      );
      expect(provisioned.code).not.toBe(first.code);
      expect(provisioned.name).toBe(`${first.name} (${first.code})`);

      const countAccounts = async () =>
        Number(
          (await world.q(`SELECT count(*)::int AS n FROM ledger_accounts WHERE company_id = $1`, [world.companyId]))[0]
            .n
        );
      const before = await countAccounts();
      const again = await setup();
      expect(again.status, again.text).toBe(200);
      expect(await countAccounts()).toBe(before);
    });
  });
});
