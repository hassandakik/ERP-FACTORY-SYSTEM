/**
 * Signed-in session reads over HTTP: /api/auth/me returns the operational
 * permissions of the selected company assignment, and the language preference
 * is stored per user (one row, updated in place), refused for unsupported
 * languages and unavailable without a session.
 */
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { rolledBackApp, withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

describe("authenticated session reads", () => {
  it("returns the selected company's operational permissions from /api/auth/me", () =>
    withFactoryWorld(async (world) => {
      await world.q(
        `UPDATE user_company_roles
            SET pos_station = 3, assigned_location_id = $3, can_sell_negative_stock = true, pos_view_only = true,
                daybook_edit_days = 4, can_access_customers = true, can_delete_records = true
          WHERE user_id = $1 AND company_id = $2`,
        [world.userId, world.companyId, world.locationId]
      );
      // The session snapshots the assignment at company selection.
      const select = await world.agent.post("/api/auth/set-company").send({ companyId: world.companyId });
      expect(select.status, select.text).toBe(200);

      const me = await world.agent.get("/api/auth/me");
      expect(me.status, me.text).toBe(200);
      expect(me.body).toMatchObject({
        username: world.username,
        currentRole: "Admin",
        currentCompanyId: world.companyId,
        currentLocationId: world.locationId,
        currentPOSStation: 3,
        canSellNegativeStock: true,
        posViewOnly: true,
        daybookEditDays: 4,
        canAccessCustomers: true,
        canDeleteRecords: true,
      });
    }));

  it("stores one language preference per user and refuses unsupported languages", () =>
    withFactoryWorld(async (world) => {
      expect((await world.agent.get("/api/language-preference")).body).toEqual({ preferredLanguage: "en" });

      for (const preferredLanguage of ["ar", "fr"]) {
        const saved = await world.agent.put("/api/language-preference").send({ preferredLanguage });
        expect([saved.status, saved.body]).toEqual([200, { preferredLanguage }]);
      }
      expect((await world.agent.get("/api/language-preference")).body).toEqual({ preferredLanguage: "fr" });
      const rows = await world.q(`SELECT preferred_language FROM user_language_preferences WHERE user_id = $1`, [
        world.userId,
      ]);
      expect(rows).toEqual([{ preferred_language: "fr" }]);

      const refused = await world.agent.put("/api/language-preference").send({ preferredLanguage: "de" });
      expect([refused.status, refused.body.message]).toEqual([400, "Invalid application language"]);
      expect((await world.agent.get("/api/language-preference")).body).toEqual({ preferredLanguage: "fr" });

      const anonymous = request(await rolledBackApp());
      expect((await anonymous.get("/api/language-preference")).status).toBe(401);
      expect((await anonymous.put("/api/language-preference").send({ preferredLanguage: "ar" })).status).toBe(401);
    }));
});
