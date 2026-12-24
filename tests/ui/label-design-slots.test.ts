/** Label colours and logos at print time: always the active company's current ones, never a stale or half-switched set. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _bannerBase64Cache,
  currentVersionedLabelBanners,
  ensureLabelDesignSlotsForPrint,
  getLabelDesignSlot,
  isCurrentVersionedLabelBanner,
  prefetchVersionedLabelBanner,
  setBannerTimestamps,
} from "@/lib/labelHtmlHelpers";
import { setLabelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const COLORS = "/api/factory/label-design-colors";
const row = (over: object = {}) => ({
  slug: "navy",
  label: "Navy",
  colorHex: "#123456",
  hasCustom: true,
  lastModified: 9,
  ...over,
});
let api: FakeApi;

beforeEach(() => {
  api = installFakeApi();
  setLabelBannerCompanyScope(7, 1, false);
});
afterEach(() => {
  setLabelBannerCompanyScope(null, 2, false);
  setBannerTimestamps({});
});

describe("label colours at print time", () => {
  it("loads them once for labels printed together", async () => {
    api.get(COLORS, [row(), row({ slug: "red", hasCustom: false, lastModified: null })]);
    await Promise.all([ensureLabelDesignSlotsForPrint(), ensureLabelDesignSlotsForPrint()]);
    expect(api.callsTo("GET", COLORS)).toHaveLength(1);
    expect(getLabelDesignSlot("navy")).toEqual({ value: "navy", label: "Navy", color: "#123456" });
    expect(currentVersionedLabelBanners()).toEqual([{ slug: "navy", timestamp: 9 }]);
    expect(isCurrentVersionedLabelBanner("navy", 9)).toBe(true);
    expect(isCurrentVersionedLabelBanner("navy", 8)).toBe(false);
    expect(isCurrentVersionedLabelBanner("red", 9)).toBe(false);
  });

  it.each([
    [respond(500, {}), "Could not load label branding"],
    [{ error: "unexpected" }, "Label branding changed while printing"],
    [[row({ colorHex: null })], "Invalid label branding response"],
  ])("stops the print when they cannot be read (%#)", async (reply, message) => {
    api.get(COLORS, reply);
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow(message);
  });

  it("offers nothing while the company is being switched", async () => {
    setBannerTimestamps({ navy: 9 }, [], [{ value: "navy", label: "Navy", color: "#123456" }]);
    setLabelBannerCompanyScope(7, 2, true);
    expect(getLabelDesignSlot("navy")).toBeUndefined();
    expect(currentVersionedLabelBanners()).toEqual([]);
    expect(isCurrentVersionedLabelBanner("navy", 9)).toBe(false);
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow("Company is changing");
    expect(api.callsTo("GET", COLORS)).toHaveLength(0);
  });
});

describe("logos kept ready for printing", () => {
  it("keeps the 24 most recent and lets the oldest go", async () => {
    const slugs = Array.from({ length: 25 }, (_, index) => `logo-${index}`);
    setBannerTimestamps(Object.fromEntries(slugs.map((slug) => [slug, 5])));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Object.assign(new Response(), { blob: async () => new Blob(["img"], { type: "image/jpeg" }) })
    );
    for (const slug of slugs) await prefetchVersionedLabelBanner(slug, 5);
    expect(Object.keys(_bannerBase64Cache)).toEqual(slugs.slice(1));
    vi.restoreAllMocks();
  });
});
