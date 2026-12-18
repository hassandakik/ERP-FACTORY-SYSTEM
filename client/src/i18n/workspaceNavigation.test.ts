import { describe, expect, it } from "vitest";
import { workspaceNavigation } from "./workspaceNavigation";

describe("localized workspace leave confirmation", () => {
  it("provides the complete English prompt", () => {
    expect(workspaceNavigation.english).toEqual({
      title: "Discard unsaved changes?",
      message: "Your changes on this page haven’t been saved. You can keep editing or discard them and go back.",
      keep: "Keep editing",
      discard: "Discard changes",
    });
  });

  it.each(["fr", "ar"] as const)("loads a complete %s prompt", async (language) => {
    await workspaceNavigation.load(language);
    for (const key of Object.keys(workspaceNavigation.english)) {
      expect(workspaceNavigation.lookup(key, language), key).toBeTruthy();
    }
    expect(workspaceNavigation.lookup("keep", language)).not.toBe(workspaceNavigation.english.keep);
    expect(workspaceNavigation.lookup("discard", language)).not.toBe(workspaceNavigation.english.discard);
  });

  it("keeps the Arabic leave prompt in Arabic script", async () => {
    await workspaceNavigation.load("ar");
    expect(workspaceNavigation.lookup("title", "ar")).toMatch(/[\u0600-\u06FF]/);
    expect(workspaceNavigation.lookup("message", "ar")).toMatch(/[\u0600-\u06FF]/);
  });
});
