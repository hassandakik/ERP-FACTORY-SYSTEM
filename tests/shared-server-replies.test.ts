import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { sendNoCompanySelected } from "../server/lib/noCompanySelected";
import { sha256Hex } from "../server/lib/sha256";

describe("sha256Hex", () => {
  it("gives the published fingerprint of 'abc'", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("reads text as UTF-8, so text and its bytes match", () => {
    const text = "البالات é";
    expect(sha256Hex(text)).toBe(createHash("sha256").update(text, "utf8").digest("hex"));
    expect(sha256Hex(Buffer.from(text, "utf8"))).toBe(sha256Hex(text));
  });
});

describe("sendNoCompanySelected", () => {
  it("answers 400 with the message and returns what json returns", () => {
    const json = vi.fn(() => "sent");
    const status = vi.fn(() => ({ json }));
    expect(sendNoCompanySelected({ status })).toBe("sent");
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ message: "No company selected" });
  });
});
