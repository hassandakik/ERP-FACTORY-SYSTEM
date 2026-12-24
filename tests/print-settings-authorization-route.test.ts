import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRINT_SETTINGS_AUTHORIZATION_PATH } from "../shared/printSettingsAuthorization";
import { registerPrintSettingsAuthorizationRoutes } from "../server/routes/factory/docs-users/printSettingsAuthorizationRoutes";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  select: vi.fn(),
  verify: vi.fn(),
  session: {} as Record<string, unknown>,
}));
vi.mock("../server/auth", () => ({
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!mocks.session.userId) return res.sendStatus(401);
    Object.assign(req, { session: mocks.session });
    next();
  },
}));
vi.mock("../server/authHelpers", () => ({ authorizeExplicitCompanyScope: () => true }));
vi.mock("../server/db", () => ({ db: { select: mocks.select } }));
vi.mock("../server/services/security/activeCompanyPermissionContext", () => ({
  getActiveCompanyPermissionContext: mocks.context,
}));
vi.mock("../server/routes/helpers/passwordHelpers", () => ({ verifyLoginPassword: mocks.verify }));
vi.mock("../server/lib/logger", () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));

const app = express();
app.use(express.json());
registerPrintSettingsAuthorizationRoutes(app);
const submit = (body: Record<string, unknown>) => request(app).post(PRINT_SETTINGS_AUTHORIZATION_PATH).send(body);
const validCredentials = { username: "approver", password: "synthetic-password" };
const user = { id: "approver-id", active: true, password: "synthetic-hash" };
function setupApprover(account: typeof user | undefined, roles: { companyId: number; role: string }[], valid = true) {
  mocks.select.mockReturnValueOnce({
    from: () => ({ where: () => ({ limit: async () => (account ? [account] : []) }) }),
  });
  mocks.select.mockReturnValueOnce({ from: () => ({ where: async () => roles }) });
  mocks.verify.mockResolvedValue(valid);
}
beforeEach(() => {
  mocks.session = { userId: "employee", currentRole: "Normal User" };
  mocks.context.mockReset().mockResolvedValue({ userId: "employee", companyId: 1, role: "Normal User" });
  mocks.select.mockReset();
  mocks.verify.mockReset();
});

describe("live print settings authorization route", () => {
  it("requires authentication", async () => {
    mocks.session = {};
    expect((await submit({})).status).toBe(401);
  });
  it.each(["Admin", "Owner", "Developer"])("recognizes canonical %s without credentials", async (role) => {
    mocks.context.mockResolvedValue({ userId: "employee", companyId: 1, role });
    expect((await submit({})).body).toEqual({ authorized: true });
    expect(mocks.select).not.toHaveBeenCalled();
  });
  it("does not trust a session override or caller-supplied role", async () => {
    mocks.session.factoryAdminOverrideUntil = Date.now() + 100000;
    expect((await submit({})).body).toEqual({ authorized: false });
    expect((await submit({ role: "Admin" })).status).toBe(400);
  });
  it.each(["Admin", "Owner", "Developer"])(
    "accepts active %s and does not elevate the employee session",
    async (role) => {
      setupApprover(user, [{ companyId: 1, role }]);
      const before = { ...mocks.session };
      expect((await submit(validCredentials)).body).toEqual({ authorized: true });
      expect(mocks.session).toEqual(before);
    }
  );
  it("rejects a bad password", async () => {
    setupApprover(user, [{ companyId: 1, role: "Admin" }], false);
    expect((await submit(validCredentials)).status).toBe(403);
  });
  it("rejects inactive, unprivileged and other-company admins", async () => {
    setupApprover({ ...user, active: false }, []);
    expect((await submit(validCredentials)).status).toBe(403);
    mocks.select.mockReset();
    setupApprover(user, [{ companyId: 1, role: "Manager" }]);
    expect((await submit(validCredentials)).status).toBe(403);
    mocks.select.mockReset();
    setupApprover(user, [{ companyId: 2, role: "Admin" }]);
    expect((await submit(validCredentials)).status).toBe(403);
  });
});
