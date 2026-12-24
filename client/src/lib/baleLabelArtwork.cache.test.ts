// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cacheLabelArtwork, getCachedLabelArtwork } from "./baleLabelArtwork";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

describe("processed label artwork cache", () => {
  it("separates monochrome and color and invalidates on company changes", () => {
    setLabelBannerCompanyScope(101, 1, false);
    const source = "data:image/png;base64,AAAA";
    cacheLabelArtwork(source, "trim-mono", "mono");
    cacheLabelArtwork(source, "trim-color", "color");
    expect(getCachedLabelArtwork(source, "trim-mono")).toBe("mono");
    expect(getCachedLabelArtwork(source, "trim-color")).toBe("color");
    setLabelBannerCompanyScope(202, 2, false);
    expect(getCachedLabelArtwork(source, "trim-mono")).toBeUndefined();
  });
  it("only caches exact current-company versioned network artwork", () => {
    setLabelBannerCompanyScope(101, 3, false);
    const version = "/labels/hmd-green.jpg?t=123&banner=v3&c=101";
    cacheLabelArtwork(version, "embed", "png");
    expect(getCachedLabelArtwork(version, "embed")).toBe("png");
    expect(getCachedLabelArtwork(version.replace("123", "124"), "embed")).toBeUndefined();
    for (const source of ["/labels/hmd-green.jpg?c=101", "/api/customer-logo", version.replace("c=101", "c=202")]) {
      cacheLabelArtwork(source, "embed", "incorrect");
      expect(getCachedLabelArtwork(source, "embed")).toBeUndefined();
    }
  });
});
