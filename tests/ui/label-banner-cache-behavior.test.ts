/**
 * Banner images on printed A4 labels. Without a design colour the banner
 * follows the article code's HMD range; with one it comes from the banner
 * cache: prefetched as a data URL before printing so the print window needs
 * no second request, cache-busted with the design's upload timestamp, and
 * left as the network URL when the prefetch fails.
 */
import {
  A4_DESIGN_OPTIONS,
  generateCombinedLabelsHtml,
  prefetchBannersForPrint,
  setBannerTimestamps,
  type LabelData,
} from "@/lib/labelHtml";
import { activateCompanyCacheScope, _testOnly_resetCompanyCacheScope } from "@/lib/companyCacheScope";
import { getDesignBannerUrl, _bannerBase64Cache } from "@/lib/labelHtmlHelpers";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const label = (overrides: Partial<LabelData> = {}): LabelData => ({
  referenceNumber: "REF-001",
  articleCode: "ART-100",
  pieces: 12,
  approxWeightKg: "45.5",
  productName: "Rice 5kg",
  ...overrides,
});

let api: FakeApi;
beforeEach(() => {
  api = installFakeApi();
  activateCompanyCacheScope(1);
  // Clear every cached banner between cases.
  setBannerTimestamps(Object.fromEntries(A4_DESIGN_OPTIONS.map((option) => [option.value, 123])));
});

describe("label header images", () => {
  it.each([
    ["HMD11-01", "/labels/hmd-purple.jpg"],
    ["HMD12-01", "/labels/hmd-green.jpg"],
    ["HMD13-01", "/labels/hmd-gold.jpg"],
    ["HMD14-01", "/labels/hmd-white.jpg"],
  ])("%s prints the %s banner", (articleCode, banner) => {
    expect(generateCombinedLabelsHtml([label({ articleCode })])).toContain(banner);
  });

  it("keeps the banner area blank for other or missing article codes", () => {
    for (const articleCode of ["ART-100", ""]) {
      const html = generateCombinedLabelsHtml([label({ articleCode })]);
      expect(new DOMParser().parseFromString(html, "text/html").querySelector(".brand-panel")?.textContent).toBe("");
      expect(html).not.toContain("/labels/hmd-");
    }
  });
});

describe("design banner cache", () => {
  it("leaves known empty banner slots blank for both explicit colors and article-code defaults", () => {
    setBannerTimestamps({ purple: null }, ["purple"]);
    expect(generateCombinedLabelsHtml([label({ designColor: "purple" })])).not.toContain("/labels/hmd-purple.jpg");
    expect(generateCombinedLabelsHtml([label({ articleCode: "HMD11-01" })])).not.toContain("/labels/hmd-purple.jpg");
  });
  const design = A4_DESIGN_OPTIONS[0].value;
  const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
  // The prefetch is fire-and-forget (fetch, then blob, then FileReader), so a
  // fixed sleep races it on a loaded runner and a late read then leaks into
  // the next case. Wait on the observable outcome instead.
  const everyBannerPrefetched = () =>
    vi.waitFor(() =>
      expect(generateCombinedLabelsHtml([label({ designColor: design })])).toContain("data:image/jpeg;base64,")
    );
  const everyBannerRequested = () => vi.waitFor(() => expect(api.callsTo("GET", /^\/labels\//).length).toBe(1));

  it("uses the network URL, cache-busted by the upload timestamp, until prefetched", () => {
    expect(generateCombinedLabelsHtml([label()], design)).toContain(`/labels/hmd-${design}.jpg`);

    setBannerTimestamps({ [design]: 1700 });

    expect(generateCombinedLabelsHtml([label()], design)).toContain(`/labels/hmd-${design}.jpg?t=1700`);
  });

  it("prints the prefetched data URL, and drops it once the banner is replaced", async () => {
    api.get(/^\/labels\/hmd-.*\.jpg/, {});
    // The fake serialises bodies as JSON, and jsdom's FileReader reads only
    // jsdom blobs: hand the reader one of those for each banner it fetched.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await realFetch(input, init);
      return { ok: response.ok, blob: async () => new Blob(["img"], { type: "image/jpeg" }) };
    }) as typeof fetch;

    await prefetchBannersForPrint([label({ designColor: design })]);
    await everyBannerPrefetched();
    globalThis.fetch = realFetch;

    expect(generateCombinedLabelsHtml([label({ designColor: design })])).toContain("data:image/jpeg;base64,");
    expect(getDesignBannerUrl("green")).not.toContain("data:");
    expect(api.callsTo("GET", /^\/labels\//).length).toBe(1);

    await prefetchBannersForPrint([label({ designColor: design })]);
    await flush();
    expect(api.callsTo("GET", /^\/labels\//).length).toBe(1);

    // A refreshed colour list with unchanged artwork keeps what was downloaded.
    setBannerTimestamps(Object.fromEntries(A4_DESIGN_OPTIONS.map((option) => [option.value, 123])));
    expect(generateCombinedLabelsHtml([label({ designColor: design })])).toContain("data:image/jpeg;base64,");
    await prefetchBannersForPrint([label({ designColor: design })]);
    await flush();
    expect(api.callsTo("GET", /^\/labels\//).length).toBe(1);

    setBannerTimestamps({ [design]: 99 });
    expect(generateCombinedLabelsHtml([label()], design)).toContain(`/labels/hmd-${design}.jpg?t=99`);
  });

  it("never prints cached artwork from the previous factory, even if the slug and timestamp match", () => {
    try {
      activateCompanyCacheScope(17);
      setBannerTimestamps({ [design]: 99 });
      _bannerBase64Cache[design] = "data:image/png;base64,cHJldmlvdXM=";
      expect(getDesignBannerUrl(design)).toBe("data:image/png;base64,cHJldmlvdXM=");
      activateCompanyCacheScope(18);
      expect(getDesignBannerUrl(design)).toContain("&c=18");
      setBannerTimestamps({ [design]: 99 });
      expect(getDesignBannerUrl(design)).toContain("?t=99&banner=v3&c=18");
      expect(getDesignBannerUrl(design)).not.toContain("data:");
    } finally {
      _testOnly_resetCompanyCacheScope();
      setBannerTimestamps({});
    }
  });

  it("does not load unused banners, customer-logo labels or blank branding", async () => {
    api.get(/^\/labels\//, respond(404, {}));
    await prefetchBannersForPrint([label({ articleCode: "HMD12-01", customerLogoUrl: "/customer.jpg" })]);
    await prefetchBannersForPrint([label({ articleCode: "HMD12-01" })], "__blank__");
    expect(api.callsTo("GET", /^\/labels\//)).toHaveLength(0);
    await prefetchBannersForPrint([label({ articleCode: "HMD12-01" }), label({ articleCode: "HMD12-01" })]);
    expect(api.callsTo("GET", /^\/labels\//)).toHaveLength(1);
  });

  it("keeps the network URL when a banner cannot be fetched", async () => {
    api.get(/^\/labels\//, respond(404, {}));

    await prefetchBannersForPrint([label({ designColor: design })]);
    await everyBannerRequested();
    await flush();

    expect(generateCombinedLabelsHtml([label()], design)).toContain(`/labels/hmd-${design}.jpg`);
  });
});
