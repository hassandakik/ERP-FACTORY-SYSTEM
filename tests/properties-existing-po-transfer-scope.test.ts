import { describe, expect, it } from "vitest";
import { existingPoTransferScope } from "../server/services/intercompany/list-existing-po-review/existingPoReview";

const otw = { containerStatus: "OTW", offloadDate: null, hasOffloadEvidence: false, containerDeleted: false };

describe("owner-approved existing PO transfer boundary", () => {
  it("only marks unreceived OTW POs for further review, not posting", () => {
    expect(existingPoTransferScope(otw, "unreceived-review")).toBe("otw-review");
    expect(existingPoTransferScope(otw, "already-linked")).toBe("held");
    expect(existingPoTransferScope(otw, "group-review")).toBe("held");
  });

  it("keeps offloaded and received POs as statement history even if other evidence is incomplete", () => {
    expect(existingPoTransferScope({ ...otw, containerStatus: "OFFLOADED" }, "evidence-review")).toBe("history-only");
    expect(existingPoTransferScope({ ...otw, offloadDate: "2026-11-01" }, "unreceived-review")).toBe("history-only");
    expect(existingPoTransferScope({ ...otw, hasOffloadEvidence: true }, "unreceived-review")).toBe("history-only");
  });

  it("holds unknown, deleted and non-OTW rows", () => {
    expect(existingPoTransferScope({ ...otw, containerStatus: null }, "unreceived-review")).toBe("held");
    expect(existingPoTransferScope({ ...otw, containerStatus: "SOLD" }, "received-review")).toBe("held");
    expect(existingPoTransferScope({ ...otw, containerDeleted: true }, "unreceived-review")).toBe("held");
  });
});
