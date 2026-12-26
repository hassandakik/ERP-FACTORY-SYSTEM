// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeDirectLabelJobs, routeBaleLabelJobs, type LabelPrintJob } from "./baleLabelPrinterRouting";
import {
  isAllowedQzMessage,
  LABEL_PRINT_MM,
  setPrintMode,
  setAssignedPrinter,
  getAssignedPrinter,
  type LabelPrintRequest,
} from "./zebraPrint";
import { SafeAgentRejection } from "./hmdPrintAgentClient";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";
import { prepareDirectLabelJobs, submitPreparedLabelJobs } from "./baleLabelDirectJobs";

const jobs: LabelPrintJob[] = [
  { format: "A4", render: () => "paper" },
  { format: "sticker", render: () => "sticker" },
];
function harness() {
  const calls: string[] = [];
  const send = vi.fn(async (request: LabelPrintRequest) => {
    request.beforeSend?.();
    calls.push("send:" + request.format);
  });
  const deps = {
    validate: vi.fn(async () => {
      calls.push("validate");
    }),
    build: vi.fn(async (job: LabelPrintJob): Promise<string> => {
      calls.push("build:" + job.format);
      return job.format;
    }),
    submitAll: vi.fn(async (requests: LabelPrintRequest[]) => Promise.allSettled(requests.map(send))),
    assertCurrent: vi.fn(),
    printer: (job: LabelPrintJob) => (job.format === "sticker" ? "Zebra" : "HP"),
  };
  return { calls, deps, send };
}
beforeEach(() => {
  localStorage.clear();
  setLabelBannerCompanyScope(1, 1, false);
});

describe("dual workstation printer routing", () => {
  it("prepares both print jobs before submitting each exactly once to its assigned printer", async () => {
    const { calls, deps } = harness();
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(calls).toEqual(["validate", "build:A4", "build:sticker", "send:A4", "send:sticker"]);
    expect(deps.submitAll).toHaveBeenCalledOnce();
    expect(deps.submitAll).toHaveBeenCalledWith([
      { format: "A4", printer: "HP", pdf: "A4", beforeSend: expect.any(Function) },
      { format: "sticker", printer: "Zebra", pdf: "sticker", beforeSend: expect.any(Function) },
    ]);
    expect(result.pending).toEqual([]);
    expect(result.sent).toEqual(jobs);
  });
  it("falls back for both when QZ is offline before any submit", async () => {
    const { deps } = harness();
    deps.validate.mockRejectedValueOnce(new Error("offline"));
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(deps.submitAll).not.toHaveBeenCalled();
    expect(result.pending).toEqual(jobs);
    expect(result.uncertain).toBe(false);
  });
  it("never repeats the confirmed paper job when sticker submission fails", async () => {
    const { deps, send } = harness();
    send
      .mockImplementationOnce(async (request) => {
        request.beforeSend?.();
      })
      .mockImplementationOnce(async (request) => {
        request.beforeSend?.();
        throw new Error("queue disconnected");
      });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.sent).toEqual([jobs[0]]);
    expect(result.pending).toEqual([jobs[1]]);
    expect(result.uncertain).toBe(true);
    expect(result.uncertainJobs).toEqual([jobs[1]]);
  });
  it("distinguishes known-unsent paper from uncertain sticker when both failed", async () => {
    const { deps, send } = harness();
    send.mockImplementationOnce(async () => { throw new Error("before submit"); });
    send.mockImplementationOnce(async request => {
      request.beforeSend?.();
      throw new Error("no acknowledgement");
    });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.pending).toEqual(jobs);
    expect(result.sent).toEqual([]);
    expect(result.uncertainJobs).toEqual([jobs[1]]);
    expect(deps.submitAll).toHaveBeenCalledOnce();
  });
  it("overlaps validation and both builds, then waits for both submissions to settle", async () => {
    const { deps, send } = harness();
    let releaseValidation!: () => void, releasePaper!: () => void, releaseSticker!: () => void;
    deps.validate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releaseValidation = resolve;
        })
    );
    deps.build.mockImplementation(
      (job) =>
        new Promise<string>((resolve) => {
          if (job.format === "A4") releasePaper = () => resolve("paper");
          else releaseSticker = () => resolve("sticker");
        })
    );
    let finishPaper!: () => void;
    send
      .mockImplementationOnce((request) => {
        request.beforeSend?.();
        return new Promise<void>((resolve) => {
          finishPaper = resolve;
        });
      })
      .mockImplementationOnce(async (request) => {
        request.beforeSend?.();
        throw new Error("sticker failed");
      });
    let finished = false;
    const running = executeDirectLabelJobs(jobs, deps).then((result) => {
      finished = true;
      return result;
    });
    expect(deps.validate).toHaveBeenCalledOnce();
    expect(deps.build).toHaveBeenCalledTimes(2);
    releaseValidation();
    releaseSticker();
    await Promise.resolve();
    expect(deps.submitAll).not.toHaveBeenCalled();
    releasePaper();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(finished).toBe(false);
    finishPaper();
    expect(await running).toMatchObject({ sent: [jobs[0]], pending: [jobs[1]], uncertain: true });
  });
  it("does not submit either label if one render fails", async () => {
    const { deps } = harness();
    deps.build.mockRejectedValueOnce(new Error("render failed"));
    expect(await executeDirectLabelJobs(jobs, deps)).toMatchObject({ sent: [], pending: jobs, uncertain: false });
    expect(deps.submitAll).not.toHaveBeenCalled();
  });
  it("stops on a changed company and never submits old-company data", async () => {
    const { deps } = harness();
    deps.assertCurrent.mockImplementationOnce(() => {
      throw new Error("company changed");
    });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.sent).toEqual([]);
    expect(deps.submitAll).not.toHaveBeenCalled();
  });
  it("does not falsely confirm a missing QZ acknowledgement or retry it", async () => {
    const { deps } = harness();
    deps.submitAll.mockImplementationOnce(async (requests) => {
      requests.forEach((request) => request.beforeSend?.());
      return [{ status: "fulfilled", value: undefined }];
    });
    expect(await executeDirectLabelJobs(jobs, deps)).toMatchObject({
      sent: [jobs[0]],
      pending: [jobs[1]],
      uncertain: true,
    });
    expect(deps.submitAll).toHaveBeenCalledOnce();
  });
  it("blocks a queued submission when the current workstation or company changed", async () => {
    const { deps } = harness();
    let allowed = true;
    deps.assertCurrent.mockImplementation(() => {
      if (!allowed) throw new Error("Company or workstation changed");
    });
    const prepared = await prepareDirectLabelJobs(jobs, deps);
    allowed = false;
    expect(await submitPreparedLabelJobs(prepared, deps)).toMatchObject({
      sent: [],
      pending: jobs,
      uncertain: false,
    });
    expect(deps.submitAll).not.toHaveBeenCalled();
  });
  it("retains independent local printer selections and exact sizes", () => {
    setPrintMode("QZ_DUAL");
    setAssignedPrinter("paper", "HP");
    setAssignedPrinter("sticker", "Zebra");
    expect(getAssignedPrinter("paper")).toBe("HP");
    expect(getAssignedPrinter("sticker")).toBe("Zebra");
    expect(LABEL_PRINT_MM.A4).toEqual({ width: 210, height: 297 });
    expect(LABEL_PRINT_MM.sticker).toEqual({ width: 76.2, height: 50.038 });
  });
  it("does not pop open tabs synchronously in direct mode", () => {
    setPrintMode("QZ_DUAL");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs, { toast: vi.fn(() => ({ id: "test", dismiss: vi.fn(), update: vi.fn() })) });
    expect(open).not.toHaveBeenCalled();
    // Change scope to prevent asynchronous fallback in this test.
    setLabelBannerCompanyScope(2, 2, false);
    open.mockRestore();
  });
  it("signs only authorized discovery and exact inline PDF jobs", () => {
    const job = { printer: "Zebra", data: "JVBERi0=" };
    const request = (call: string, params: unknown) => JSON.stringify({ call, params, timestamp: Date.now() });
    const data = [{ type: "pixel", format: "pdf", flavor: "base64", data: job.data }];
    expect(isAllowedQzMessage(request("printers.find", {}), null, true)).toBe(true);
    expect(isAllowedQzMessage(request("printers.find", {}), null)).toBe(false);
    expect(isAllowedQzMessage(request("print", { printer: { name: "Zebra" }, data }), job)).toBe(true);
    expect(isAllowedQzMessage(request("print", { printer: { name: "Zebra", file: "/tmp/output" }, data }), job)).toBe(
      false
    );
    expect(isAllowedQzMessage(request("print", { printer: { name: "HP" }, data }), job)).toBe(false);
    expect(
      isAllowedQzMessage(
        request("print", { printer: { name: "Zebra" }, data: [{ ...data[0], data: "different" }] }),
        job
      )
    ).toBe(false);
    expect(isAllowedQzMessage(request("file.write", {}), job)).toBe(false);
  });
  it("falls back automatically for a confirmed agent rejection and excludes submitted paper", async () => {
    const { deps, send } = harness();
    send
      .mockImplementationOnce(async (request) => {
        request.beforeSend?.();
      })
      .mockImplementationOnce(async (request) => {
        request.beforeSend?.();
        throw new SafeAgentRejection("offline");
      });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.sent).toEqual([jobs[0]]);
    expect(result.pending).toEqual([jobs[1]]);
    expect(result.uncertain).toBe(false);
  });
  it("does not open tabs synchronously in agent mode", () => {
    setPrintMode("HMD_AGENT");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs, { toast: vi.fn(() => ({ id: "test", dismiss: vi.fn(), update: vi.fn() })) });
    expect(open).not.toHaveBeenCalled();
    setLabelBannerCompanyScope(2, 2, false);
    open.mockRestore();
  });
  it("sends PNG arrays to the agent without PDF conversion or popups", async () => {
    const client = await import("./hmdPrintAgentClient");
    const renderer = await import("./baleLabelPdf");
    const helpers = await import("./labelHtmlHelpers");
    const pair = { token: "test", paper: "HP", sticker: "Zebra" };
    setPrintMode("HMD_AGENT");
    try {
      vi.spyOn(client, "getAgentPair").mockReturnValue(pair);
      vi.spyOn(client, "validateAgentPrinters").mockResolvedValue(undefined);
      vi.spyOn(helpers, "ensureLabelDesignSlotsForPrint").mockResolvedValue(undefined);
      const raster = vi.spyOn(renderer, "buildBaleLabelRasterPages").mockImplementation(async (html) => [html]);
      const pdf = vi.spyOn(renderer, "buildBaleLabelPdf");
      const send = vi.spyOn(client, "submitAgentJob").mockImplementation(async (_, __, ___, ____, start) => start());
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      const toast = vi.fn(() => ({ id: "test", dismiss: vi.fn(), update: vi.fn() }));
      routeBaleLabelJobs(jobs, { toast });
      await vi.waitFor(() =>
        expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Labels sent to assigned printers" }))
      );
      expect(send.mock.calls.map((call) => call.slice(1, 4))).toEqual([
        ["HP", "A4", ["paper"]],
        ["Zebra", "sticker", ["sticker"]],
      ]);
      expect(raster).toHaveBeenCalledTimes(2);
      expect(pdf).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
  it("prints nothing through the agent when its printers change while the labels are prepared", async () => {
    const client = await import("./hmdPrintAgentClient");
    const renderer = await import("./baleLabelPdf");
    const helpers = await import("./labelHtmlHelpers");
    setPrintMode("HMD_AGENT");
    try {
      const saved = vi.spyOn(client, "getAgentPair").mockReturnValue({ token: "test", paper: "HP", sticker: "Zebra" });
      vi.spyOn(client, "validateAgentPrinters").mockResolvedValue(undefined);
      vi.spyOn(helpers, "ensureLabelDesignSlotsForPrint").mockResolvedValue(undefined);
      vi.spyOn(renderer, "buildBaleLabelRasterPages").mockImplementation(async (html) => {
        saved.mockReturnValue({ token: "test", paper: "Other", sticker: "Zebra" });
        return [html];
      });
      const send = vi.spyOn(client, "submitAgentJob").mockResolvedValue(undefined);
      vi.spyOn(window, "open").mockReturnValue(null);
      const toast = vi.fn(() => ({ id: "test", dismiss: vi.fn(), update: vi.fn() }));
      routeBaleLabelJobs(jobs, { toast });
      await vi.waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({ title: "HMD Print Agent unavailable — browser fallback" })
        )
      );
      expect(send).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
