/**
 * Factory and Properties routes used to pick their company with their own
 * `factoryCompanyId || currentCompanyId`. They now use resolveActiveCompanyId, which
 * must pick the same company there, and must never let the pinned Factory company
 * leak into an ERP route.
 */
import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { resolveActiveCompanyId } from "../server/routes/helpers/resolveActiveCompanyId";

const FACTORY = 7;
const ERP = 3;

function request(originalUrl: string, session: { factoryCompanyId?: number | null; currentCompanyId?: number | null }) {
  const part: Pick<Request, "originalUrl" | "path"> & { session: object } = {
    originalUrl,
    path: originalUrl.split("?", 1)[0],
    session,
  };
  return part as Request;
}

const PINNED = [
  "/api/factory/bales",
  "/api/factory/bales?companyId=99",
  "/api/properties/rentals",
  "/API/Factory/bales",
];
const ERP_ROUTES = [
  "/api/vouchers",
  "/api/factory/containers/5/documents",
  "/api/containers/5/freight",
  "/api/factoryx",
];

describe("resolveActiveCompanyId", () => {
  it.each(PINNED)("uses the pinned company on %s, then the selected one", (url) => {
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY, currentCompanyId: ERP }))).toBe(FACTORY);
    expect(resolveActiveCompanyId(request(url, { currentCompanyId: ERP }))).toBe(ERP);
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: null, currentCompanyId: null }))).toBeNull();
  });

  it.each(ERP_ROUTES)("never uses the pinned Factory company on %s", (url) => {
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY, currentCompanyId: ERP }))).toBe(ERP);
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY }))).toBeNull();
  });
});
