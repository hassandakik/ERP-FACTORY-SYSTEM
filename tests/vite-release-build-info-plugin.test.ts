import { describe, expect, it } from "vitest";
import { findBuildIdentityInAssets } from "../build/viteReleaseBuildInfoPlugin";

const info = {
  version: "3.28.1",
  commit: "0123456789abcdef0123456789abcdef01234567",
  builtAt: "2026-12-21T10:00:00.000Z",
};

describe("release build info plugin", () => {
  it("flags hashed assets that embed the commit or build time", () => {
    const leaked = findBuildIdentityInAssets(
      {
        "assets/index-abc123.js": { type: "chunk", code: 'const b={commit:"0123456789abcdef0123"}' },
        "assets/app-def456.css": { type: "asset", source: "/* 2026-12-21T10:00:00.000Z */" },
        "assets/clean-0a1b2c.js": { type: "chunk", code: "export const x = 1;" },
        "index.html": { type: "asset", source: info.commit },
      },
      info
    );
    expect(leaked).toEqual(["assets/index-abc123.js", "assets/app-def456.css"]);
  });

  it("does not guard short or missing commits", () => {
    expect(
      findBuildIdentityInAssets(
        { "assets/a-1.js": { type: "chunk", code: "abc" } },
        { ...info, commit: "", builtAt: "" }
      )
    ).toEqual([]);
  });
});
