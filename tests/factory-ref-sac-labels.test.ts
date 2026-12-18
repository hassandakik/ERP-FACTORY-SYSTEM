import { describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import {
  MAX_REF_SAC_LABELS,
  refSacLabelRequest,
  refSacLabelResponse,
  type RefSacLabelJob,
} from "../shared/factoryRefSacLabels";
import {
  buildRefSacLabelHtml,
  barcodeDataUrl,
  formatRefSacWeight,
} from "../client/src/pages/factory/bales-hub/refSacLabelHtml";
import { buildRefSacZpl, refSacZplField } from "../client/src/pages/factory/bales-hub/refSacLabelZpl";
import { assertRefSacPrintImagesReady } from "../client/src/pages/factory/bales-hub/refSacPrintReadiness";
import { resolveFactoryBackendAccessRequirement } from "../server/middleware/factoryBackendAccessBoundary";

const base = { expectedCompanyId: 1, layout: "sticker", includePrice: false } as const;
const label = {
  referenceNumber: "REFSAC-42",
  masterReference: "MB-7",
  companyName: "Factory & Co",
  productName: '<img src=x onerror="bad()">',
  articleCode: "^XZ~JA",
  weightKg: "25.125",
  price: null,
  barcodeSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L0 10"/></svg>',
};
const job: RefSacLabelJob = { masterReference: "MB-7", layout: "sticker", includePrice: false, labels: [label] };

describe("Dedicated REF SAC labels", () => {
  it("validates scope, selections, limits and price opt-in without accepting arbitrary barcode data", () => {
    expect(refSacLabelRequest.safeParse({ ...base, selection: "all" }).success).toBe(true);
    expect(refSacLabelRequest.safeParse({ ...base, selection: "selected", references: ["REFSAC-42"] }).success).toBe(
      true
    );
    for (const references of [
      [],
      ["REF123"],
      ["REFSAC-0"],
      ["REFSAC-42", "REFSAC-42"],
      Array.from({ length: MAX_REF_SAC_LABELS + 1 }, (_, i) => "REFSAC-" + (i + 1)),
    ]) {
      expect(refSacLabelRequest.safeParse({ ...base, selection: "selected", references }).success).toBe(false);
    }
    expect(refSacLabelRequest.safeParse({ ...base, selection: "all", price: "999" }).success).toBe(false);
    expect(refSacLabelResponse.safeParse(job).success).toBe(true);
  });
  it("prints one correctly sized sticker per reference with exact weight and optional price", () => {
    const html = buildRefSacLabelHtml(job);
    expect(html).toContain("3in 1.97in");
    expect(html).toContain("REFSAC-42");
    expect(html).toContain("MASTER BALE MB-7");
    expect(html).toContain("25.125 KG");
    expect(html).toContain("Factory &amp; Co");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
    expect(html).toContain("data:image/svg+xml");
    expect(html).not.toContain(label.barcodeSvg);
    expect(decodeURIComponent(barcodeDataUrl(label.barcodeSvg).split(",")[1])).toBe(label.barcodeSvg);
    expect(formatRefSacWeight("20.100")).toBe("20.1");
    const priced = { ...label, price: { sellingPrice: "50.00", currencyCode: "USD" } };
    expect(buildRefSacLabelHtml({ ...job, labels: [priced] })).not.toContain("$50");
    expect(buildRefSacLabelHtml({ ...job, includePrice: true, labels: [priced] })).toContain("$50");
  });
  it("groups bulk A4 labels in sheets of ten with no trailing empty sheet", () => {
    const labels = Array.from({ length: 11 }, (_, i) => ({ ...label, referenceNumber: "REFSAC-" + (i + 1) }));
    const html = buildRefSacLabelHtml({ ...job, layout: "a4", labels });
    expect(html).toContain("A4 portrait");
    expect(html.match(/<section class="sheet">/g)).toHaveLength(2);
    expect(html.match(/<article class="ref-sac-label"/g)).toHaveLength(11);
  });
  it("escapes every Zebra field and emits one label per sack", () => {
    const zpl = buildRefSacZpl(job);
    expect(zpl).toContain("^PW609");
    expect(zpl).toContain("^LL400");
    expect(zpl).toContain("^BCN,100");
    expect(zpl).toContain(refSacZplField("REFSAC-42"));
    expect(zpl.match(/\^XA/g)).toHaveLength(1);
    expect(zpl.match(/\^XZ/g)).toHaveLength(1);
    expect(zpl).not.toContain("~JA");
    expect(() => buildRefSacZpl({ ...job, layout: "a4" })).toThrow(/sticker/);
  });
  it("waits for every barcode and refuses incomplete or empty print documents", async () => {
    const ready = { decode: async () => undefined, naturalWidth: 200, naturalHeight: 80 };
    const doc = (images: unknown[]): Pick<Document, "querySelectorAll"> => ({
      querySelectorAll: vi.fn().mockReturnValue(images),
    });
    await expect(assertRefSacPrintImagesReady(doc([ready, ready]), 2)).resolves.toBeUndefined();
    await expect(assertRefSacPrintImagesReady(doc([ready]), 2)).rejects.toThrow(/all prepared/);
    await expect(assertRefSacPrintImagesReady(doc([{ ...ready, naturalWidth: 0 }]), 1)).rejects.toThrow(/empty/);
    await expect(
      assertRefSacPrintImagesReady(
        doc([
          {
            ...ready,
            decode: async () => {
              throw new Error("bad image");
            },
          },
        ]),
        1
      )
    ).rejects.toThrow("bad image");
  });
  it("uses the existing factory Bale Explorer permission boundary", () => {
    const path = "/master-bales/7/ref-sacs/labels";
    const req = {
      method: "POST",
      path,
      originalUrl: "/api/factory" + path,
      query: {},
      body: {},
      session: {},
    } as Request;
    expect(resolveFactoryBackendAccessRequirement(req)).toMatchObject({ pageKey: "factory/bales-hub" });
  });
});
