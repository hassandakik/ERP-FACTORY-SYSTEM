import { afterEach, describe, expect, it } from "vitest";
import { markOfflinePageRead } from "../server/security/access/offlinePageReadPolicy";

const originalFlag = process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
afterEach(() => {
  if (originalFlag === undefined) delete process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
  else process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = originalFlag;
});

function run(
  role: string,
  options: { companyId?: number; sessionCompanyId?: number; userId?: string; sessionUserId?: string } = {}
) {
  process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
  const headers = new Map<string, string>();
  const req = {
    method: "GET",
    path: "/api/pos/customers",
    query: {},
    session: {
      currentCompanyId: options.sessionCompanyId ?? 7,
      userId: options.sessionUserId ?? options.userId ?? "reader",
    },
    get(name: string) {
      return name === "X-ERP-Offline-Read" ? "1" : undefined;
    },
  };
  const res = {
    setHeader(name: string, value: string) {
      headers.set(name, value);
    },
    vary() {
      return undefined;
    },
  };
  markOfflinePageRead(
    req as never,
    res as never,
    { methodFallback: false, crossCompany: new Set(), companyScope: "active-company" } as never,
    {
      companyId: options.companyId ?? 7,
      userId: options.userId ?? "reader",
      role,
    } as never
  );
  return headers;
}

describe("offline POS customer balance scope", () => {
  it("refuses a saved-response header to location-bound POS terminal actors", () => {
    expect(run("POS").has("X-ERP-Offline-Read-Scope")).toBe(false);
  });

  it("marks the already-authorized response only for its exact non-terminal actor and company", () => {
    expect(run("Admin").get("X-ERP-Offline-Read-Scope")).toBe("7:reader");
    expect(run("Admin", { companyId: 8 }).has("X-ERP-Offline-Read-Scope")).toBe(false);
    expect(run("Admin", { userId: "other", sessionUserId: "reader" }).has("X-ERP-Offline-Read-Scope")).toBe(false);
  });
});
