import { describe, expect, it } from "vitest";
import { createReleaseBuildSnapshot, findBuildIdentityInAssets } from "../build/viteReleaseBuildInfoPlugin";

const info = {
  version: "3.28.1",
  commit: "0123456789abcdef0123456789abcdef01234567",
  builtAt: "2026-12-21T10:00:00.000Z",
};

describe("release build info plugin", () => {
  it("uses one history snapshot for the build version and exact installed release notes", () => {
    const entries = [{ version: info.version, date: "2026-12-21", changes: ["Newest merged change"] }];
    let reads = 0;
    const snapshot = createReleaseBuildSnapshot({
      readHistory: () => { reads++; return entries; },
      resolveInfo: (history) => ({ ...info, version: history[0].version }),
    });
    expect(reads).toBe(1);
    expect(JSON.parse(snapshot.history)[0]).toEqual({ ...entries[0], buildCommit: info.commit });
    expect(snapshot.info.version).toBe(entries[0].version);
    expect(() => createReleaseBuildSnapshot({
      readHistory: () => entries,
      resolveInfo: () => ({ ...info, version: "3.28.0" }),
    })).toThrow("does not match");
  });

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
