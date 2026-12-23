// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeDirectLabelJobs, routeBaleLabelJobs, type LabelPrintJob } from "./baleLabelPrinterRouting";
import { isAllowedQzMessage, LABEL_PRINT_MM, setPrintMode, setAssignedPrinter, getAssignedPrinter } from "./zebraPrint";
import { SafeAgentRejection } from "./hmdPrintAgentClient";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

const jobs: LabelPrintJob[] = [{ format: "A4", render: () => "paper" }, { format: "sticker", render: () => "sticker" }];
function harness() {
  const calls: string[] = [];
  const deps = {
    validate: vi.fn(async () => { calls.push("validate"); }),
    build: vi.fn(async (job: LabelPrintJob) => { calls.push("build:" + job.format); return job.format; }),
    submit: vi.fn(async (job: LabelPrintJob, _printer: string, _pdf: string, start: () => void) => { start(); calls.push("send:" + job.format); }),
    assertCurrent: vi.fn(),
    printer: (job: LabelPrintJob) => job.format === "sticker" ? "Zebra" : "HP",
  };
  return { calls, deps };
}
beforeEach(() => { localStorage.clear(); setLabelBannerCompanyScope(1, 1, false); });

describe("dual workstation printer routing", () => {
  it("prepares both print jobs before submitting each exactly once to its assigned printer", async () => {
    const { calls, deps } = harness();
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(calls).toEqual(["validate", "build:A4", "build:sticker", "send:A4", "send:sticker"]);
    expect(deps.submit).toHaveBeenNthCalledWith(1, jobs[0], "HP", "A4", expect.any(Function));
    expect(deps.submit).toHaveBeenNthCalledWith(2, jobs[1], "Zebra", "sticker", expect.any(Function));
    expect(result.pending).toEqual([]);
    expect(result.sent).toEqual(jobs);
  });
  it("falls back for both when QZ is offline before any submit", async () => {
    const { deps } = harness();
    deps.validate.mockRejectedValueOnce(new Error("offline"));
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(deps.submit).not.toHaveBeenCalled();
    expect(result.pending).toEqual(jobs);
    expect(result.uncertain).toBe(false);
  });
  it("never repeats the confirmed paper job when sticker submission fails", async () => {
    const { deps } = harness();
    deps.submit.mockImplementationOnce(async (_job, _printer, _pdf, start) => start())
      .mockImplementationOnce(async (_job, _printer, _pdf, start) => { start(); throw new Error("queue disconnected"); });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.sent).toEqual([jobs[0]]);
    expect(result.pending).toEqual([jobs[1]]);
    expect(result.uncertain).toBe(true);
  });
  it("falls back automatically for a confirmed agent rejection and excludes submitted paper", async () => {
    const { deps } = harness();
    deps.submit.mockImplementationOnce(async (_job, _printer, _pdf, start) => start())
      .mockImplementationOnce(async (_job, _printer, _pdf, start) => { start(); throw new SafeAgentRejection("offline"); });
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
    setLabelBannerCompanyScope(2, 2, false); open.mockRestore();
  });
  it("stops on a changed company and never submits old-company data", async () => {
    const { deps } = harness();
    deps.assertCurrent.mockImplementationOnce(() => { throw new Error("company changed"); });
    const result = await executeDirectLabelJobs(jobs, deps);
    expect(result.sent).toEqual([]);
    expect(deps.submit).not.toHaveBeenCalled();
  });
  it("retains independent local printer selections and exact sizes", () => {
    setPrintMode("QZ_DUAL"); setAssignedPrinter("paper", "HP"); setAssignedPrinter("sticker", "Zebra");
    expect(getAssignedPrinter("paper")).toBe("HP"); expect(getAssignedPrinter("sticker")).toBe("Zebra");
    expect(LABEL_PRINT_MM.A4).toEqual({ width: 210, height: 297 });
    expect(LABEL_PRINT_MM.sticker).toEqual({ width: 76.2, height: 50.038 });
  });
  it("does not pop open tabs synchronously in direct mode", () => {
    setPrintMode("QZ_DUAL");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    routeBaleLabelJobs(jobs, { toast: vi.fn(() => ({ id: "test", dismiss: vi.fn(), update: vi.fn() })) });
    expect(open).not.toHaveBeenCalled();
    // Change scope to prevent asynchronous fallback in this test.
    setLabelBannerCompanyScope(2, 2, false); open.mockRestore();
  });
  it("signs only authorized discovery and exact inline PDF jobs", () => {
    const job = { printer: "Zebra", data: "JVBERi0=" };
    const request = (call: string, params: unknown) => JSON.stringify({ call, params, timestamp: Date.now() });
    const data = [{ type: "pixel", format: "pdf", flavor: "base64", data: job.data }];
    expect(isAllowedQzMessage(request("printers.find", {}), null, true)).toBe(true);
    expect(isAllowedQzMessage(request("printers.find", {}), null)).toBe(false);
    expect(isAllowedQzMessage(request("print", { printer: { name: "Zebra" }, data }), job)).toBe(true);
    expect(isAllowedQzMessage(request("print", { printer: { name: "Zebra", file: "/tmp/output" }, data }), job)).toBe(false);
    expect(isAllowedQzMessage(request("print", { printer: { name: "HP" }, data }), job)).toBe(false);
    expect(isAllowedQzMessage(request("print", { printer: { name: "Zebra" }, data: [{ ...data[0], data: "different" }] }), job)).toBe(false);
    expect(isAllowedQzMessage(request("file.write", {}), job)).toBe(false);
  });
});

