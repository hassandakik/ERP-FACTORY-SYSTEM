import { describe, expect, it } from "vitest";

import { avatarColor, initials } from "./avatars";

describe("avatars", () => {
  it("shows the first letters of the first two names", () => {
    expect(initials("  jane   mary doe ")).toBe("JM");
    expect(initials("")).toBe("");
  });

  it("gives one name the same colour everywhere, and names different ones", () => {
    expect(avatarColor("Jane Doe")).toBe(avatarColor("Jane Doe"));
    expect(new Set(["Ali", "Marie", "Jane", "Omar", "Sara", "Paul"].map(avatarColor)).size).toBeGreaterThan(2);
  });
});
