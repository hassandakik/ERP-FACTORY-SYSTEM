import { describe, expect, it } from "vitest";
import { restrictedConnectionString, switchToRestrictedLogin } from "../server/schema/restrictedLogin.mjs";

const OWNER = "postgresql://erp_user:s3cret%2Fword@db-host:5432/erp?sslmode=require";

describe("restricted database login", () => {
  it("keeps server, database and options, and derives a stable password that is not the owner's", () => {
    const url = new URL(restrictedConnectionString(OWNER));
    expect([url.username, url.host, url.pathname, url.search]).toEqual([
      "erp_app_login",
      "db-host:5432",
      "/erp",
      "?sslmode=require",
    ]);
    expect(url.password).toMatch(/^[0-9a-f]{64}$/);
    expect(restrictedConnectionString(OWNER)).toBe(url.toString());
    expect(restrictedConnectionString(OWNER.replace("s3cret", "other"))).not.toBe(url.toString());
    expect(() => restrictedConnectionString("postgresql://erp_user@db-host/erp")).toThrow(/password/);
  });

  it("changes nothing until it is switched on", () => {
    const env = { DATABASE_URL: OWNER };
    switchToRestrictedLogin(env);
    expect(env).toEqual({ DATABASE_URL: OWNER });
  });

  it("replaces the owner connection, forgets it and requires the restricted role", () => {
    const env: NodeJS.ProcessEnv = {
      DATABASE_RESTRICTED_LOGIN: "1",
      DATABASE_URL: "postgresql://unused:unused@db-host/erp",
      MIGRATION_DATABASE_URL: OWNER,
    };
    switchToRestrictedLogin(env);
    expect(env.DATABASE_URL).toBe(restrictedConnectionString(OWNER));
    expect(env.DATABASE_REQUIRE_RESTRICTED_ROLE).toBe("1");
    expect(env.MIGRATION_DATABASE_URL).toBeUndefined();
    expect(() => switchToRestrictedLogin({ DATABASE_RESTRICTED_LOGIN: "1" })).toThrow(/DATABASE_URL/);
  });
});
