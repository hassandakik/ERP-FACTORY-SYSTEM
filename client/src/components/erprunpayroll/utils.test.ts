import { describe, expect, it } from "vitest";

import { AVATAR_COLORS, getAvatarColor, getInitials } from "./utils";

describe("ERP payroll presentation helpers", () => {
  it("keeps worker initials limited to the first two names", () => {
    expect(getInitials("  jane   mary doe ")).toBe("JM");
  });

  it("assigns the same palette color for the same worker name", () => {
    const color = getAvatarColor("Jane Doe");

    expect(AVATAR_COLORS).toContain(color);
    expect(getAvatarColor("Jane Doe")).toBe(color);
  });
});
