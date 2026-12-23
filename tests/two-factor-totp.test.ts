/**
 * Building blocks of authenticator-app two-factor sign-in: the RFC 6238 code
 * generator, encryption of stored secrets, recovery codes and the policy that
 * decides who must use a second factor.
 */
import { describe, expect, it } from "vitest";

import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  totpCodeForStep,
  totpProvisioningUri,
  totpStep,
  verifyTotp,
} from "../server/security/totp";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  openTwoFactorSecret,
  sealTwoFactorSecret,
} from "../server/security/twoFactorSecretBox";
import { isTwoFactorRequired, twoFactorRequiredRoles } from "../server/services/security/twoFactorPolicy";

// RFC 6238 appendix B: SHA-1 secret "12345678901234567890" (8-digit vectors, last six digits shown).
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("matches the RFC test vectors", () => {
    const vectors: [number, string][] = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
    ];
    for (const [seconds, code] of vectors) {
      expect(totpCodeForStep(RFC_SECRET, Math.floor(seconds / 30)), String(seconds)).toBe(code);
    }
  });

  it("round-trips base32 and makes 160-bit secrets", () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Decode(" gezd-gnbv ")).toEqual(Buffer.from("12345"));
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(() => base32Decode("not!base32")).toThrow();
  });

  it("accepts one step of clock drift either way and returns the step that matched", () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step), now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step + 2), now)).toBeNull();
  });

  it("ignores spaces and refuses anything but six digits", () => {
    const now = 1_700_000_000_000;
    const code = totpCodeForStep(RFC_SECRET, totpStep(now));
    expect(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now)).not.toBeNull();
    for (const bad of ["", "12345", "1234567", "abcdef", `${code}0`]) {
      expect(verifyTotp(RFC_SECRET, bad, now), bad).toBeNull();
    }
  });

  it("builds an otpauth link authenticator apps read", () => {
    const uri = new URL(totpProvisioningUri("JBSWY3DPEHPK3PXP", "amina", "Dakzo ERP"));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.host).toBe("totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/Dakzo ERP:amina");
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: "JBSWY3DPEHPK3PXP",
      issuer: "Dakzo ERP",
      algorithm: "SHA1",
      digits: "6",
      period: "30",
    });
  });
});

describe("two-factor secret encryption", () => {
  const env = { SESSION_SECRET: "a-session-secret-that-is-long-enough" };

  it("seals with a fresh IV each time and opens only with the same key", () => {
    const first = sealTwoFactorSecret("JBSWY3DPEHPK3PXP", env);
    const second = sealTwoFactorSecret("JBSWY3DPEHPK3PXP", env);
    expect(first).not.toBe(second);
    expect(first).not.toContain("JBSWY3DPEHPK3PXP");
    expect(openTwoFactorSecret(first, env)).toBe("JBSWY3DPEHPK3PXP");
    expect(() => openTwoFactorSecret(first, { SESSION_SECRET: "a-different-session-secret-entirely" })).toThrow();
  });

  it("prefers TWO_FACTOR_ENCRYPTION_KEY over the session secret", () => {
    const dedicated = { ...env, TWO_FACTOR_ENCRYPTION_KEY: "k".repeat(40) };
    const sealed = sealTwoFactorSecret("SECRET", dedicated);
    expect(openTwoFactorSecret(sealed, { ...dedicated, SESSION_SECRET: "rotated-session-secret-value-123" })).toBe(
      "SECRET"
    );
    expect(() => openTwoFactorSecret(sealed, env)).toThrow();
  });

  it("refuses a tampered ciphertext", () => {
    const [version, iv, tag, data] = sealTwoFactorSecret("SECRET", env).split(".");
    const flipped = Buffer.from(data, "base64url");
    flipped[0] ^= 1;
    expect(() => openTwoFactorSecret([version, iv, tag, flipped.toString("base64url")].join("."), env)).toThrow();
  });
});

describe("recovery codes", () => {
  it("makes ten distinct codes and hashes them however they are typed", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const [code] = codes;
    expect(hashRecoveryCode(code.toLowerCase().replace(/-/g, " "))).toBe(hashRecoveryCode(code));
    expect(hashRecoveryCode(code)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRecoveryCode(code)).not.toBe(hashRecoveryCode(codes[1]));
  });
});

describe("two-factor policy", () => {
  it("requires no first-login authenticator setup by default in any environment", () => {
    expect([...twoFactorRequiredRoles({ NODE_ENV: "production" })]).toEqual([]);
    expect(twoFactorRequiredRoles({ NODE_ENV: "development" }).size).toBe(0);
    expect(twoFactorRequiredRoles({ NODE_ENV: "test" }).size).toBe(0);
  });

  it("follows TWO_FACTOR_REQUIRED_ROLES, including none", () => {
    expect([...twoFactorRequiredRoles({ NODE_ENV: "test", TWO_FACTOR_REQUIRED_ROLES: " Admin , Manager" })]).toEqual([
      "Admin",
      "Manager",
    ]);
    expect(twoFactorRequiredRoles({ NODE_ENV: "production", TWO_FACTOR_REQUIRED_ROLES: "none" }).size).toBe(0);
    expect(twoFactorRequiredRoles({ NODE_ENV: "production", TWO_FACTOR_REQUIRED_ROLES: "" }).size).toBe(0);
  });

  it("disables second-factor challenges by default even for enrolled and privileged accounts", () => {
    for (const env of [
      {},
      { NODE_ENV: "production", TWO_FACTOR_REQUIRED_ROLES: "Owner,Admin" },
      { TWO_FACTOR_ENABLED: "0", TWO_FACTOR_REQUIRED_ROLES: "Owner" },
    ]) {
      expect(isTwoFactorRequired({ roles: ["Owner"], enrolled: true }, env)).toBe(false);
      expect(isTwoFactorRequired({ roles: ["Owner"], enrolled: false }, env)).toBe(false);
    }
  });

  it("asks anyone holding a required role in any company, and anyone enrolled when enabled", () => {
    const production = { NODE_ENV: "production", TWO_FACTOR_ENABLED: "1", TWO_FACTOR_REQUIRED_ROLES: "Admin" };
    expect(isTwoFactorRequired({ roles: ["Cashier", "Admin"], enrolled: false }, production)).toBe(true);
    expect(isTwoFactorRequired({ roles: ["Cashier", "Manager"], enrolled: false }, production)).toBe(false);
    expect(isTwoFactorRequired({ roles: [], enrolled: true }, production)).toBe(true);
    expect(
      isTwoFactorRequired(
        { roles: ["Owner"], enrolled: false },
        { TWO_FACTOR_ENABLED: "1", TWO_FACTOR_REQUIRED_ROLES: "none" }
      )
    ).toBe(false);
    expect(
      isTwoFactorRequired(
        { roles: ["Cashier"], enrolled: true },
        { TWO_FACTOR_ENABLED: "1", TWO_FACTOR_REQUIRED_ROLES: "none" }
      )
    ).toBe(true);
  });
});
