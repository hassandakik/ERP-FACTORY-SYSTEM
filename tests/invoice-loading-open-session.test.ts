import { describe, expect, it } from "vitest";
import { summarySessionId } from "../server/services/factory/invoice-loading/invoiceLoadingRecords";

describe("loading summary session", () => {
  const sessions = [
    { id: 20, status: "COMPLETED" },
    { id: 21, status: "OPEN" },
    { id: 22, status: "CANCELLED" },
  ];

  it("details the open session when the scanner asks for it", () => {
    expect(summarySessionId(sessions, "open")).toBe(21);
    expect(summarySessionId([sessions[0], sessions[2]], "open")).toBeUndefined();
  });

  it("keeps a named session, and details none when none is asked for", () => {
    expect(summarySessionId(sessions, 20)).toBe(20);
    expect(summarySessionId(sessions)).toBeUndefined();
  });
});
