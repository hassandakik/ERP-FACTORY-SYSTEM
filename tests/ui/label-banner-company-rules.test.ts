/**
 * Company and version rules for label artwork: only a banner uploaded for the
 * current company, at its current version, may be warmed or reused, and the
 * label colours are read again at print time.
 */
import { setLabelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import {
  _bannerBase64Cache,
  currentVersionedLabelBanners,
  ensureLabelDesignSlotsForPrint,
  getLabelDesignSlot,
  isCurrentVersionedLabelBanner,
  prefetchVersionedLabelBanner,
  setBannerTimestamps,
} from "@/lib/labelHtmlHelpers";

const image = (size = 3) => new Blob(["x".repeat(size)], { type: "image/jpeg" });
const fetchMock = vi.fn();
const answer = (body: unknown, ok = true) => fetchMock.mockResolvedValue({ ok, json: async () => body });

let revision = 0;
const useCompany = (companyId: number | null, transitioning = false) =>
  setLabelBannerCompanyScope(companyId, ++revision, transitioning);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  useCompany(7);
});
afterEach(() => {
  vi.unstubAllGlobals();
  useCompany(null);
});

describe("versioned label banners", () => {
  it("knows only uploaded banners of the current company at their current version", () => {
    setBannerTimestamps({ navy: 100, blue: null, gold: 50 }, ["gold"]);
    expect(currentVersionedLabelBanners()).toEqual([{ slug: "navy", timestamp: 100 }]);
    expect(isCurrentVersionedLabelBanner("navy", 100)).toBe(true);
    expect(isCurrentVersionedLabelBanner("navy", 99)).toBe(false);
    expect(isCurrentVersionedLabelBanner("gold", 50)).toBe(false);

    useCompany(8);
    expect(isCurrentVersionedLabelBanner("navy", 100)).toBe(false);
    useCompany(8, true);
    expect(currentVersionedLabelBanners()).toEqual([]);
    expect(getLabelDesignSlot("purple")).toBeUndefined();
  });

  it("downloads a banner once and shares a download that is still running", async () => {
    setBannerTimestamps({ navy: 100 });
    fetchMock.mockResolvedValue({ ok: true, blob: async () => image() });
    const first = prefetchVersionedLabelBanner("navy", 100);
    expect(prefetchVersionedLabelBanner("navy", 100)).toBe(first);
    expect(await first).toMatch(/^data:image\/jpeg;base64,/);
    expect(await prefetchVersionedLabelBanner("navy", 100)).toBe(await first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/labels/hmd-navy.jpg?t=100&banner=v3&c=7", { credentials: "include" });
  });

  it("does not download an outdated version, or anything while the company changes", async () => {
    setBannerTimestamps({ navy: 100 });
    expect(await prefetchVersionedLabelBanner("navy", 99)).toBeUndefined();
    useCompany(7, true);
    expect(await prefetchVersionedLabelBanner("navy", 100)).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not keep a file that is not an image, or artwork replaced during its download", async () => {
    setBannerTimestamps({ navy: 100 });
    fetchMock.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["no"], { type: "text/html" }) });
    expect(await prefetchVersionedLabelBanner("navy", 100)).toBeUndefined();

    fetchMock.mockResolvedValueOnce({ ok: true, blob: async () => image() });
    const replaced = prefetchVersionedLabelBanner("navy", 100);
    setBannerTimestamps({ navy: 200 });
    expect(await replaced).toBeUndefined();
    expect(_bannerBase64Cache.navy).toBeUndefined();
  });

  it("keeps the 24 most recent banners", async () => {
    const slugs = Array.from({ length: 25 }, (_, index) => `slot-${index}`);
    setBannerTimestamps(Object.fromEntries(slugs.map((slug) => [slug, 100])));
    fetchMock.mockImplementation(async () => ({ ok: true, blob: async () => image() }));
    for (const slug of slugs) await prefetchVersionedLabelBanner(slug, 100);
    expect(Object.keys(_bannerBase64Cache)).toEqual(slugs.slice(1));
  });
});

describe("label colours at print time", () => {
  const navy = { slug: "navy", label: "Navy", colorHex: "#123456", hasCustom: true, lastModified: 100 };
  const blue = { slug: "blue", label: "Blue", colorHex: "#165bb6", hasCustom: false, lastModified: null };

  it("reads the colours once for simultaneous paper and sticker prints", async () => {
    answer([navy, blue]);
    await Promise.all([ensureLabelDesignSlotsForPrint(), ensureLabelDesignSlotsForPrint()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getLabelDesignSlot("navy")).toEqual({ value: "navy", label: "Navy", color: "#123456" });
    expect(currentVersionedLabelBanners()).toEqual([{ slug: "navy", timestamp: 100 }]);
  });

  it("stops the print when the colours cannot be read", async () => {
    answer([], false);
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow("Could not load label branding");
    answer([{ slug: "navy" }]);
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow("Invalid label branding response");
    answer({ message: "unexpected" });
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow("Label branding changed while printing");
  });

  it("stops the print when the company changes, and reads nothing without a company", async () => {
    answer([navy]);
    const printing = ensureLabelDesignSlotsForPrint();
    useCompany(8);
    await expect(printing).rejects.toThrow("Label branding changed while printing");
    useCompany(8, true);
    await expect(ensureLabelDesignSlotsForPrint()).rejects.toThrow("Company is changing");
    fetchMock.mockClear();
    useCompany(null);
    await ensureLabelDesignSlotsForPrint();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
