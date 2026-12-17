/**
 * Boundary cases of the fail-closed session policy: each timestamp, timeout,
 * credential version, company and password-confirmation check is pinned at the
 * exact value where it flips, so a weakened comparison is caught.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_IDLE_TIMEOUT_MS,
  decideSessionSecurity,
  nextCredentialVersion,
  SessionSecurityError,
  type SessionSecurityInput,
  type SessionSecurityState,
} from "../server/services/security/sessionSecurityPolicy";

const now = 1_800_000_000_000;
const valid = { valid: true, code: "SESSION_VALID" };
const invalid = (code: string) => ({ valid: false, code });

function session(overrides: Partial<SessionSecurityState> = {}): SessionSecurityState {
  return {
    userId: 1,
    createdAt: now - 60_000,
    lastSeenAt: now - 1_000,
    absoluteExpiresAt: now + 60_000,
    credentialVersion: 4,
    currentCompanyId: 10,
    passwordConfirmedAt: now - 1_000,
    ...overrides,
  };
}

function decide(sessionOverrides: Partial<SessionSecurityState> = {}, overrides: Partial<SessionSecurityInput> = {}) {
  return decideSessionSecurity({
    session: session(sessionOverrides),
    activeCredentialVersion: 4,
    now,
    ...overrides,
  });
}

describe("SessionSecurityError", () => {
  it("says Unauthorized only for a missing session and Forbidden otherwise", () => {
    const missing = new SessionSecurityError("SESSION_REQUIRED");
    expect(missing.message).toBe("Unauthorized");
    expect(missing.name).toBe("SessionSecurityError");
    expect(missing.code).toBe("SESSION_REQUIRED");
    expect(new SessionSecurityError("SESSION_IDLE_EXPIRED").message).toBe("Forbidden");
  });
});

describe("decideSessionSecurity timestamps", () => {
  it("requires a user", () => {
    expect(decide({ userId: null })).toEqual(invalid("SESSION_REQUIRED"));
    expect(decide({ userId: 0 })).toEqual(invalid("SESSION_REQUIRED"));
  });

  it("refuses each missing, non-numeric, non-finite, zero or future timestamp", () => {
    const bad: unknown[] = [null, undefined, "1000", Number.NaN, Number.POSITIVE_INFINITY, 0, -1];
    for (const value of bad) {
      expect(decide({ createdAt: value as number })).toEqual(invalid("SESSION_TIMESTAMPS_INVALID"));
      expect(decide({ lastSeenAt: value as number })).toEqual(invalid("SESSION_TIMESTAMPS_INVALID"));
    }
    expect(decide({ createdAt: now + 1 })).toEqual(invalid("SESSION_TIMESTAMPS_INVALID"));
    expect(decide({ lastSeenAt: now + 1 })).toEqual(invalid("SESSION_TIMESTAMPS_INVALID"));
  });

  it("accepts timestamps equal to now and as small as one millisecond", () => {
    expect(decide({ createdAt: now, lastSeenAt: now })).toEqual(valid);
    expect(decide({ createdAt: 1, lastSeenAt: now }, { absoluteLifetimeMs: now })).toEqual(valid);
  });
});

describe("decideSessionSecurity idle timeout", () => {
  it("expires one millisecond after the idle timeout, not at it", () => {
    expect(decide({ lastSeenAt: now - 5_000 }, { idleTimeoutMs: 5_000 })).toEqual(valid);
    expect(decide({ lastSeenAt: now - 5_001 }, { idleTimeoutMs: 5_000 })).toEqual(invalid("SESSION_IDLE_EXPIRED"));
    expect(decide({ lastSeenAt: now - DEFAULT_IDLE_TIMEOUT_MS })).toEqual(valid);
  });

  it("fails closed on a zero, negative or non-finite idle timeout", () => {
    for (const idleTimeoutMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(decide({}, { idleTimeoutMs })).toEqual(invalid("SESSION_IDLE_EXPIRED"));
    }
  });
});

describe("decideSessionSecurity absolute lifetime", () => {
  it("derives the expiry from createdAt plus the lifetime when none is stored", () => {
    const created = now - 1_000;
    expect(decide({ createdAt: created, absoluteExpiresAt: null }, { absoluteLifetimeMs: 1_001 })).toEqual(valid);
    expect(decide({ createdAt: created, absoluteExpiresAt: null }, { absoluteLifetimeMs: 1_000 })).toEqual(
      invalid("SESSION_ABSOLUTE_EXPIRED")
    );
  });

  it("uses a stored expiry and expires at exactly that instant", () => {
    expect(decide({ absoluteExpiresAt: now + 1 })).toEqual(valid);
    expect(decide({ absoluteExpiresAt: now })).toEqual(invalid("SESSION_ABSOLUTE_EXPIRED"));
  });

  it("fails closed on a zero, negative or non-finite lifetime", () => {
    for (const absoluteLifetimeMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(decide({}, { absoluteLifetimeMs })).toEqual(invalid("SESSION_ABSOLUTE_EXPIRED"));
    }
  });
});

describe("decideSessionSecurity credential version", () => {
  it("accepts version zero and refuses negative, fractional or non-numeric versions", () => {
    expect(decide({ credentialVersion: 0 }, { activeCredentialVersion: 0 })).toEqual(valid);
    expect(decide({ credentialVersion: -1 }, { activeCredentialVersion: -1 })).toEqual(
      invalid("SESSION_CREDENTIALS_REVOKED")
    );
    expect(decide({ credentialVersion: 1.5 }, { activeCredentialVersion: 1.5 })).toEqual(
      invalid("SESSION_CREDENTIALS_REVOKED")
    );
    const textVersion: Record<string, unknown> = { credentialVersion: "4" };
    expect(decide({ ...textVersion })).toEqual(invalid("SESSION_CREDENTIALS_REVOKED"));
    expect(decide({ credentialVersion: null })).toEqual(invalid("SESSION_CREDENTIALS_REVOKED"));
  });
});

describe("decideSessionSecurity company context", () => {
  it("requires a positive integer company unless the caller opts out", () => {
    for (const currentCompanyId of [null, 0, -1, 1.5]) {
      expect(decide({ currentCompanyId })).toEqual(invalid("SESSION_COMPANY_REQUIRED"));
      expect(decide({ currentCompanyId }, { requireCompanyContext: false })).toEqual(valid);
    }
    expect(decide({ currentCompanyId: 1 })).toEqual(valid);
  });
});

describe("decideSessionSecurity password confirmation", () => {
  const sensitive = { requireRecentPasswordConfirmation: true };

  it("ignores a stale confirmation when the action is not sensitive", () => {
    expect(decide({ passwordConfirmedAt: null })).toEqual(valid);
  });

  it("accepts a confirmation up to and including the maximum age", () => {
    expect(decide({ passwordConfirmedAt: now }, sensitive)).toEqual(valid);
    expect(decide({ passwordConfirmedAt: now - 5 * 60_000 }, sensitive)).toEqual(valid);
    expect(decide({ passwordConfirmedAt: now - 5 * 60_000 - 1 }, sensitive)).toEqual(
      invalid("SESSION_PASSWORD_CONFIRMATION_REQUIRED")
    );
  });

  it("uses a caller-supplied maximum age", () => {
    const shortWindow = { ...sensitive, passwordConfirmationMaxAgeMs: 1_000 };
    expect(decide({ passwordConfirmedAt: now - 1_000 }, shortWindow)).toEqual(valid);
    expect(decide({ passwordConfirmedAt: now - 2_000 }, shortWindow)).toEqual(
      invalid("SESSION_PASSWORD_CONFIRMATION_REQUIRED")
    );
  });

  it("refuses a missing or future confirmation and a non-positive or non-finite maximum age", () => {
    expect(decide({ passwordConfirmedAt: null }, sensitive)).toEqual(invalid("SESSION_PASSWORD_CONFIRMATION_REQUIRED"));
    expect(decide({ passwordConfirmedAt: now + 1 }, sensitive)).toEqual(
      invalid("SESSION_PASSWORD_CONFIRMATION_REQUIRED")
    );
    for (const passwordConfirmationMaxAgeMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(decide({ passwordConfirmedAt: now }, { ...sensitive, passwordConfirmationMaxAgeMs })).toEqual(
        invalid("SESSION_PASSWORD_CONFIRMATION_REQUIRED")
      );
    }
  });
});

describe("nextCredentialVersion", () => {
  it("increments from zero up to the largest safe integer", () => {
    expect(nextCredentialVersion(0)).toBe(1);
    expect(nextCredentialVersion(Number.MAX_SAFE_INTEGER - 1)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("refuses negative, fractional and exhausted versions with a revocation error", () => {
    for (const version of [-1, 1.5, Number.MAX_SAFE_INTEGER]) {
      expect(() => nextCredentialVersion(version)).toThrowError(
        expect.objectContaining({ code: "SESSION_CREDENTIALS_REVOKED", message: "Forbidden" })
      );
    }
  });
});
