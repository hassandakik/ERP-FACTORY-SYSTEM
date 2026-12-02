/**
 * Screen-feed capture failures are sanitized before they are stored, logged or
 * streamed: URLs and e-mail addresses are masked, control characters removed,
 * length bounded, unknown stages and empty reasons rejected.
 */
import { describe, expect, it } from "vitest";
import {
  sanitizeScreenFeedCapture,
  sanitizeScreenFeedFailure,
  sanitizeScreenFeedFailureReason,
} from "../server/services/screenFeedService";

describe("screen feed capture failure sanitizing", () => {
  it("sanitizes production capture failure reasons before storage or logs", () => {
    const sanitized = sanitizeScreenFeedFailureReason(
      "SecurityError at https://erp.example.com/private?token=abc user@example.com\nsecret\tvalue"
    );

    expect(sanitized).toContain("[url]");
    expect(sanitized).toContain("[email]");
    expect(sanitized).not.toContain("token=abc");
    expect(sanitized).not.toContain("user@example.com");
    expect(sanitized).not.toMatch(/[\r\n\t]/);
    expect(sanitized?.length ?? 0).toBeLessThanOrEqual(180);
  });

  it("accepts bounded diagnostic payloads and rejects malformed ones", () => {
    expect(
      sanitizeScreenFeedFailure({
        stage: "encode",
        reason: "SecurityError while encoding https://example.com/private",
        durationMs: 824,
      })
    ).toEqual({ stage: "encode", reason: "SecurityError while encoding [url]", durationMs: 824 });

    expect(
      sanitizeScreenFeedFailure({
        stage: "upload",
        reason: "Screen frame upload rejected (413).",
        durationMs: 1200,
      })
    ).toEqual({ stage: "upload", reason: "Screen frame upload rejected (413).", durationMs: 1200 });

    expect(sanitizeScreenFeedFailure({ stage: "not-real", reason: "x", durationMs: 1 })).toBeNull();
    expect(sanitizeScreenFeedFailure({ stage: "pipeline", reason: "", durationMs: 1 })).toBeNull();
    expect(sanitizeScreenFeedFailure({ stage: "pipeline", reason: "x", durationMs: 31_000 })).toEqual({
      stage: "pipeline",
      reason: "x",
    });
  });

  it("preserves only sanitized fallback reasons in frame metadata", () => {
    const capture = sanitizeScreenFeedCapture({
      width: 1280,
      height: 720,
      source: "fallback",
      quality: 0.5,
      encodedBytes: 80_000,
      durationMs: 900,
      failureReason: "Canvas failed on https://erp.example.com/a user@example.com",
    });

    expect(capture).toEqual({
      width: 1280,
      height: 720,
      source: "fallback",
      quality: 0.5,
      encodedBytes: 80_000,
      durationMs: 900,
      failureReason: "Canvas failed on [url] [email]",
    });
  });
});
