// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeBaleLabelJobs, type LabelPrintJob } from "./baleLabelPrinterRouting";
import { printLabelSheets } from "./labelPrintWindows";
import type { LabelData } from "./labelHtml";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";
import * as baleLabelPdf from "./baleLabelPdf";
import * as printWindow from "./baleLabelPrintWindow";
import * as labelHtmlHelpers from "./labelHtmlHelpers";
import * as zebraPrint from "./zebraPrint";
import { enableQualifiedPrinter } from "./baleLabelFastPrintSettings";
import { QUALIFICATION_ORDER, type QualificationSample } from "./qzPrinterQualification";

const mocks = {
  build: vi.spyOn(baleLabelPdf, "buildBaleLabelPdf"),
  native: vi.spyOn(baleLabelPdf, "buildNativeStickerZpl"),
  submit: vi.spyOn(zebraPrint, "printLabelRequests"),
  writeSingle: vi.spyOn(printWindow, "writeBaleLabelWindow"),
  writePair: vi.spyOn(printWindow, "writeBaleLabelPair"),
};

const jobs = (id: number): LabelPrintJob[] => [
  { format: "A4", render: () => id + ":paper" },
  { format: "sticker", render: () => id + ":sticker" },
];
const toast = vi.fn(
  (_options: Parameters<NonNullable<NonNullable<Parameters<typeof routeBaleLabelJobs>[1]>["toast"]>>[0]) => ({
    id: "test",
    dismiss: vi.fn(),
    update: vi.fn(),
  })
);
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
beforeEach(() => {
  toast.mockClear();
  localStorage.clear();
  setLabelBannerCompanyScope(1, 1, false);
  vi.spyOn(zebraPrint, "getAssignedPrinter").mockImplementation((role) => (role === "paper" ? "HP" : "Zebra"));
  vi.spyOn(zebraPrint, "isDualPrinterMode").mockReturnValue(true);
  vi.spyOn(zebraPrint, "validateDualPrinters").mockResolvedValue(undefined);
  vi.spyOn(labelHtmlHelpers, "ensureLabelDesignSlotsForPrint").mockResolvedValue(undefined);
  mocks.build = vi.spyOn(baleLabelPdf, "buildBaleLabelPdf").mockImplementation(async (html) => html);
  mocks.native = vi.spyOn(baleLabelPdf, "buildNativeStickerZpl").mockResolvedValue(null);
  mocks.submit = vi.spyOn(zebraPrint, "printLabelRequests").mockImplementation((requests) =>
    Promise.allSettled(
      requests.map(async (request) => {
        request.beforeSend?.();
      })
    )
  );
  mocks.writeSingle = vi.spyOn(printWindow, "writeBaleLabelWindow").mockReturnValue(undefined);
  mocks.writePair = vi
    .spyOn(printWindow, "writeBaleLabelPair")
    .mockImplementation((paper, sticker) => !!(paper || sticker));
});
afterEach(() => {
  setLabelBannerCompanyScope(null, 2, false);
  vi.restoreAllMocks();
});

/** The fake submit as first installed, to delegate to after a test's own step. */
function originalSubmit() {
  const submit = mocks.submit.getMockImplementation();
  if (!submit) throw new Error("expected the fake submit implementation");
  return submit;
}

describe("continuous QZ Tray routing and manual fallback", () => {
  it("submits one paper job and one mixed-quantity sticker job without a popup", async () => {
    const labels: LabelData[] = [
      {
        referenceNumber: "REF-100",
        articleCode: "A1",
        pieces: 1,
        approxWeightKg: "25",
        productName: "Bale A",
        stickerCopies: 2,
      },
      { referenceNumber: "REF-101", articleCode: "B1", pieces: 1, approxWeightKg: "30", productName: "Bale B" },
    ];
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    printLabelSheets(labels, undefined, { toast });
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
    const requests = mocks.submit.mock.calls[0][0];
    expect(requests.map(({ printer, format }) => [printer, format])).toEqual([
      ["HP", "A4"],
      ["Zebra", "sticker"],
    ]);
    const refs = (request: (typeof requests)[number]) => {
      if (!("pdf" in request)) throw new Error("expected PDF");
      const doc = new DOMParser().parseFromString(request.pdf, "text/html");
      return Array.from(doc.querySelectorAll(".reference-number"), (node) => node.textContent);
    };
    expect(refs(requests[0])).toEqual(["REF-100", "REF-101"]);
    expect(refs(requests[1])).toEqual(["REF-100", "REF-100", "REF-101"]);
    await vi.waitFor(() => expect(toast.mock.calls.at(-1)?.[0].title).toBe("Labels sent to assigned printers"));
    expect(open).not.toHaveBeenCalled();
  });

  it("uses the normal browser fallback with the original mixed sticker quantities when QZ is offline", async () => {
    vi.spyOn(zebraPrint, "validateDualPrinters").mockRejectedValueOnce(new Error("offline"));
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    printLabelSheets([
      { referenceNumber: "REF-100", articleCode: "A1", pieces: 1, approxWeightKg: "25", productName: "Bale A", stickerCopies: 2 },
      { referenceNumber: "REF-101", articleCode: "B1", pieces: 1, approxWeightKg: "30", productName: "Bale B" },
    ], undefined, { toast });
    await vi.waitFor(() => expect(mocks.writePair).toHaveBeenCalledOnce());
    expect(mocks.submit).not.toHaveBeenCalled();
    const refs = (html: string) => Array.from(new DOMParser().parseFromString(html, "text/html").querySelectorAll(".reference-number"), node => node.textContent);
    const [, , paper, sticker] = mocks.writePair.mock.calls[0];
    expect(refs(paper())).toEqual(["REF-100", "REF-101"]);
    expect(refs(sticker())).toEqual(["REF-100", "REF-100", "REF-101"]);
  });

  it("automatically prints only a definitely unsent sticker when QZ accepted paper", async () => {
    mocks.submit.mockImplementationOnce(async requests => {
      requests[0].beforeSend?.();
      return [{ status: "fulfilled", value: undefined }, { status: "rejected", reason: new Error("sticker not submitted") }];
    });
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    routeBaleLabelJobs(jobs(1), { toast });
    await vi.waitFor(() => expect(mocks.writeSingle).toHaveBeenCalledOnce());
    expect(mocks.writePair).not.toHaveBeenCalled();
    expect(mocks.writeSingle.mock.calls[0][1]()).toBe("1:sticker");
    expect(mocks.writeSingle.mock.calls[0][3]).toEqual({ autoPrint: true });
  });

  it("automatically prints the known-unsent paper and offers the uncertain sticker in one review window", async () => {
    mocks.submit.mockImplementationOnce(async requests => {
      requests[1].beforeSend?.();
      return [{ status: "rejected", reason: new Error("paper not submitted") }, { status: "rejected", reason: new Error("sticker uncertain") }];
    });
    const open = vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    routeBaleLabelJobs(jobs(1), { toast });
    await vi.waitFor(() => expect(mocks.writeSingle).toHaveBeenCalledOnce());
    expect(open).toHaveBeenCalledOnce();
    expect(mocks.writePair).not.toHaveBeenCalled();
    expect(mocks.writeSingle.mock.calls[0][1]()).toBe("1:paper");
    expect(mocks.writeSingle.mock.calls[0][3]).toMatchObject({
      autoPrint: true, reviewMode: true, confirmationRequired: false,
      alternate: { confirmationRequired: true, render: expect.any(Function) },
    });
  });

  it("opens both uncertain jobs for manual review without automatically printing either", async () => {
    mocks.submit.mockImplementationOnce(async requests => {
      requests.forEach(request => request.beforeSend?.());
      return requests.map(() => ({ status: "rejected" as const, reason: new Error("lost acknowledgement") }));
    });
    const open = vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    routeBaleLabelJobs(jobs(1), { toast });
    await vi.waitFor(() => expect(mocks.writeSingle).toHaveBeenCalledOnce());
    expect(open).toHaveBeenCalledOnce();
    expect(mocks.writePair).not.toHaveBeenCalled();
    expect(mocks.writeSingle.mock.calls[0][3]).toMatchObject({
      autoPrint: false, reviewMode: true, confirmationRequired: true,
      alternate: { confirmationRequired: true },
    });
  });

  it("does not resubmit an uncertain legacy raw sticker through the direct engine", () => {
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    routeBaleLabelJobs([jobs(1)[1]], { toast, reviewSticker: true });
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(mocks.writeSingle.mock.calls[0][3]).toMatchObject({ autoPrint: false, confirmationRequired: true });
  });

  it("prepares the next batch while the first is accepting, without opening popups or sending out of order", async () => {
    const accepting = gate();
    const submit = originalSubmit();
    mocks.submit
      .mockImplementationOnce(async (requests) => {
        requests.forEach((request) => request.beforeSend?.());
        await accepting.promise;
        return requests.map(() => ({ status: "fulfilled" as const, value: undefined }));
      })
      .mockImplementationOnce(submit);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs(1), { toast });
    routeBaleLabelJobs(jobs(2), { toast });
    routeBaleLabelJobs(jobs(3), { toast });
    await vi.waitFor(() => {
      expect(mocks.submit).toHaveBeenCalledTimes(1);
      expect(mocks.build).toHaveBeenCalledTimes(4);
    });
    accepting.release();
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(3));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(3));
    expect(
      mocks.submit.mock.calls.map(([requests]) =>
        requests.map((request) => ("pdf" in request ? request.pdf : request.nativeZpl))
      )
    ).toEqual([
      ["1:paper", "1:sticker"],
      ["2:paper", "2:sticker"],
      ["3:paper", "3:sticker"],
    ]);
    expect(open).not.toHaveBeenCalled();
  });

  it("retains blocked fallback batches across new submissions and opens only the uncertain unsent sticker manually", async () => {
    const submit = originalSubmit();
    mocks.submit
      .mockImplementationOnce(async (requests) => {
        requests.forEach((request) => request.beforeSend?.());
        return [
          { status: "fulfilled", value: undefined },
          { status: "rejected", reason: new Error("sticker uncertain") },
        ];
      })
      .mockImplementationOnce(submit);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs(1), { toast });
    routeBaleLabelJobs(jobs(2), { toast });
    await vi.waitFor(() => expect(toast.mock.calls.at(-1)?.[0].title).toBe("Print popups blocked"));
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(toast.mock.calls.at(-1)?.[0].title).toBe("Print popups blocked"));
    const action = toast.mock.calls.at(-1)?.[0].action;
    // Radix renders the same onClick supplied by our retry action.
    const actionProps: unknown = action?.props;
    const retry = () => (actionProps as { onClick: () => void }).onClick();
    const target = { closed: false } as Window;
    open.mockReturnValue(target);
    retry();
    expect(mocks.writePair).not.toHaveBeenCalled();
    expect(mocks.writeSingle).toHaveBeenCalledTimes(1);
    expect(mocks.writeSingle.mock.calls[0][1]()).toBe("1:sticker");
    expect(mocks.writeSingle.mock.calls[0][3]).toMatchObject({ autoPrint: false, reviewMode: true, confirmationRequired: true });
    retry();
    expect(mocks.writeSingle).toHaveBeenCalledTimes(1);
  });

  it("keeps the same mixed sticker HTML through native conversion failure and a single PDF submission", async () => {
    const samples: QualificationSample[] = QUALIFICATION_ORDER.map((variant, index) => ({
      variant,
      reference: "TEST-10000" + index,
      scannedReference: "TEST-10000" + index,
      qualityConfirmed: true,
      acknowledgeMs: 100,
      outputMs: variant === "standard" ? 2000 : 1300,
    }));
    enableQualifiedPrinter({ format: "sticker", printer: "Zebra", qualifiedAt: Date.now(), samples });
    mocks.native.mockResolvedValueOnce(null);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    printLabelSheets(
      [
        {
          referenceNumber: "REF-100",
          articleCode: "A1",
          pieces: 1,
          approxWeightKg: "25",
          productName: "Bale A",
          stickerCopies: 2,
        },
        { referenceNumber: "REF-101", articleCode: "B1", pieces: 1, approxWeightKg: "30", productName: "Bale B" },
      ],
      undefined,
      { toast }
    );
    await vi.waitFor(() => expect(toast.mock.calls.at(-1)?.[0].title).toBe("Labels sent to assigned printers"));
    expect(mocks.native).toHaveBeenCalledOnce();
    expect(mocks.submit).toHaveBeenCalledOnce();
    const requests = mocks.submit.mock.calls[0][0];
    expect(requests).toHaveLength(2);
    const sticker = requests.find((request) => request.format === "sticker");
    if (!sticker || !("pdf" in sticker)) throw new Error("expected verified PDF fallback");
    expect(sticker.pdf).toBe(mocks.native.mock.calls[0][0]);
    const doc = new DOMParser().parseFromString(sticker.pdf, "text/html");
    expect(Array.from(doc.querySelectorAll(".reference-number"), (node) => node.textContent)).toEqual([
      "REF-100", "REF-100", "REF-101",
    ]);
    expect(open).not.toHaveBeenCalled();
  });

  it("uses only qualified fast paths and falls back to PDF before sending an unsupported native job", async () => {
    const samples: QualificationSample[] = QUALIFICATION_ORDER.map((variant, index) => ({
      variant,
      reference: "TEST-10000" + index,
      scannedReference: "TEST-10000" + index,
      qualityConfirmed: true,
      acknowledgeMs: 100,
      outputMs: variant === "standard" ? 2000 : 1300,
    }));
    enableQualifiedPrinter({ format: "sticker", printer: "Zebra", qualifiedAt: Date.now(), samples });
    enableQualifiedPrinter({ format: "A4", printer: "HP", qualifiedAt: Date.now(), samples });
    mocks.native.mockResolvedValueOnce("encoded-native").mockResolvedValueOnce(null);
    routeBaleLabelJobs(jobs(4), { toast });
    routeBaleLabelJobs(jobs(5), { toast });
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(mocks.native).toHaveBeenCalledTimes(2);
    expect(mocks.build.mock.calls[0][3]).toEqual({ hybridA4: true });
    expect(
      mocks.submit.mock.calls.map(([requests]) =>
        requests.map((request) => ("pdf" in request ? request.pdf : request.nativeZpl))
      )
    ).toEqual([
      ["4:paper", "encoded-native"],
      ["5:paper", "5:sticker"],
    ]);
  });

  it("never submits queued old-company data after a company switch", async () => {
    const accepting = gate();
    mocks.submit.mockImplementationOnce(async (requests) => {
      requests.forEach((request) => request.beforeSend?.());
      await accepting.promise;
      return requests.map(() => ({ status: "fulfilled" as const, value: undefined }));
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs(1), { toast });
    routeBaleLabelJobs(jobs(2), { toast });
    await vi.waitFor(() => expect(mocks.build).toHaveBeenCalledTimes(4));
    setLabelBannerCompanyScope(2, 2, false);
    accepting.release();
    // Submit a fresh-company batch behind the two queued entries; when it
    // finishes, the old-company batch must have already been discarded.
    routeBaleLabelJobs(jobs(3), { toast });
    await vi.waitFor(() => expect(toast.mock.calls.at(-1)?.[0].title).toBe("Labels sent to assigned printers"));
    expect(
      mocks.submit.mock.calls.map(([requests]) =>
        requests.map((request) => ("pdf" in request ? request.pdf : request.nativeZpl))
      )
    ).toEqual([
      ["1:paper", "1:sticker"],
      ["3:paper", "3:sticker"],
    ]);
    expect(open).not.toHaveBeenCalled();
  });
});
