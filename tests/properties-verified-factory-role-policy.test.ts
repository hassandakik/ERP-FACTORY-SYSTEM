import { describe, expect, it } from "vitest";
import { canAuthorizeVerifiedFactoryImport } from "../server/routes/import/verifiedFactoryImportRolePolicy";

describe("Properties verified Factory exception role policy", () => {
  const admin={companyId:11,role:"Admin"}, owner={companyId:22,role:"Owner"};
  it("requires independently privileged ERP and Factory memberships", () => {
    expect(canAuthorizeVerifiedFactoryImport([admin,owner],11,22)).toBe(true);
    expect(canAuthorizeVerifiedFactoryImport([admin],11,22)).toBe(false);
    expect(canAuthorizeVerifiedFactoryImport([owner],11,22)).toBe(false);
    expect(canAuthorizeVerifiedFactoryImport([admin,{...owner,role:"Normal User"}],11,22)).toBe(false);
    expect(canAuthorizeVerifiedFactoryImport([{...admin,role:"Manager"},owner],11,22)).toBe(false);
    expect(canAuthorizeVerifiedFactoryImport([admin,owner],11,11)).toBe(false);
    expect(canAuthorizeVerifiedFactoryImport([admin,owner],0,22)).toBe(false);
  });
  it("follows canonical Developer fallback without overriding a direct lower role", () => {
    const developer={companyId:99,role:"Developer"};
    expect(canAuthorizeVerifiedFactoryImport([developer],11,22)).toBe(true);
    expect(canAuthorizeVerifiedFactoryImport([developer,{companyId:22,role:"Normal User"}],11,22)).toBe(false);
  });
});
