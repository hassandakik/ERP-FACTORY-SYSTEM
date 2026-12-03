/**
 * Remote Support names the page a user is on: known routes get their label,
 * anything else is turned into readable words.
 */
import { describe, expect, it } from "vitest";
import { getPageLabel } from "@/pages/settings/pageLabels";

describe("page labels", () => {
  it("names known routes and the dashboard", () => {
    expect(getPageLabel("")).toBe("Dashboard");
    expect(getPageLabel("/")).toBe("Dashboard");
    expect(getPageLabel("/vouchers/journal")).toBe("Journal Vouchers");
    expect(getPageLabel("/deleted-items")).toBe("Deleted Items");
  });

  it("turns other routes into readable words", () => {
    expect(getPageLabel("/factory/bale-stock-entry")).toBe("Factory > Bale Stock Entry");
  });
});
