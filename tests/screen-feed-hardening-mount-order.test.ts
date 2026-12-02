/**
 * In the real application the screen-feed transport hardening runs in front of
 * the screen-feed routes: a malformed watched-user id is refused by the
 * hardening layer before the authenticated frame route is reached.
 */
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

describe("screen feed hardening mount order", () => {
  it("answers a malformed watched-user id before the frame route's sign-in check", async () => {
    const app = await rolledBackApp();
    const malformed = await request(app).get("/api/screen-feed/not%20valid!");
    expect([malformed.status, malformed.body.message]).toEqual([400, "Invalid watched user ID."]);
    // A well-formed id passes the hardening layer and reaches the route's sign-in check.
    const wellFormed = await request(app).get("/api/screen-feed/employee-42");
    expect(wellFormed.status).toBe(401);
  });
});
