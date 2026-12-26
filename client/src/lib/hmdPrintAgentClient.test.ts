// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  agentStatus,
  getAgentPair,
  pairAgent,
  setAgentPrinters,
  submitAgentJob,
  SafeAgentRejection,
  validateAgentPrinters,
  unpairAgent,
} from "./hmdPrintAgentClient";
import { getPrintMode, setPrintMode, isAutomaticPrinterMode, isDualPrinterMode } from "./zebraPrint";
const token = "a".repeat(64);
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const status = {
  version: "1.0.0",
  paper: "HP",
  sticker: "Zebra",
  printers: [
    { name: "HP", status: 0 },
    { name: "Zebra", status: 0 },
  ],
  active: 0,
};
const mock = vi.fn<typeof fetch>();
beforeEach(() => {
  localStorage.clear();
  mock.mockReset();
  vi.stubGlobal("fetch", mock);
});
async function configure() {
  mock.mockResolvedValueOnce(response({ token }));
  await pairAgent("12345678");
  mock.mockResolvedValueOnce(response({ paper: "HP", sticker: "Zebra" }));
  await setAgentPrinters("HP", "Zebra");
}
describe("HMD Print Agent browser integration", () => {
  it("keeps existing QZ and browser modes independent", () => {
    expect(getPrintMode()).toBe("BROWSER");
    setPrintMode("HMD_AGENT");
    expect(isAutomaticPrinterMode()).toBe(true);
    expect(isDualPrinterMode()).toBe(false);
    setPrintMode("QZ_DUAL");
    expect(isDualPrinterMode()).toBe(true);
  });
  it("pairs and saves separate assignments without server credentials", async () => {
    await configure();
    expect(getAgentPair()).toEqual({ token, paper: "HP", sticker: "Zebra" });
    expect(mock.mock.calls[0][0]).toBe("http://127.0.0.1:17843/v1/pair");
    expect(mock.mock.calls[1][1]).toMatchObject({
      credentials: "omit",
      targetAddressSpace: "loopback",
      headers: { Authorization: "Bearer " + token },
    });
    mock.mockResolvedValueOnce(response(status));
    await expect(agentStatus()).resolves.toEqual(status);
  });
  it("rejects changed assignments and missing printer before sending", async () => {
    await configure();
    mock.mockResolvedValueOnce(response({ ...status, paper: "Other" }));
    await expect(validateAgentPrinters(getAgentPair(), ["HP"])).rejects.toThrow("changed");
    mock.mockResolvedValueOnce(response({ ...status, paper: "Other" }));
    await expect(validateAgentPrinters(getAgentPair(), ["Other"])).rejects.toThrow("missing");
  });
  it("accepts spool acknowledgment and never posts twice", async () => {
    await configure();
    mock.mockImplementationOnce(async (_url, opts) =>
      response({ id: JSON.parse(String(opts?.body)).id, state: "submitted", message: "accepted" })
    );
    const start = vi.fn();
    await submitAgentJob(getAgentPair(), "HP", "A4", ["png"], start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it("reconciles lost acknowledgment by querying the same durable ID", async () => {
    await configure();
    let id = "";
    mock.mockImplementationOnce(async (_url, opts) => {
      id = JSON.parse(String(opts?.body)).id;
      throw Error("network lost");
    });
    mock.mockImplementationOnce(async (url) => {
      expect(url).toBe("http://127.0.0.1:17843/v1/jobs/" + id);
      return response({ id, state: "submitted", message: "accepted" });
    });
    await submitAgentJob(getAgentPair(), "HP", "A4", ["png"], vi.fn());
    expect(mock).toHaveBeenCalledTimes(4);
  });
  it("only uses safe rejection for confirmed rejected state; unknown outcome warns", async () => {
    await configure();
    mock.mockImplementationOnce(async (_url, opts) =>
      response({ id: JSON.parse(String(opts?.body)).id, state: "rejected", message: "offline" })
    );
    await expect(submitAgentJob(getAgentPair(), "HP", "A4", ["png"], vi.fn())).rejects.toBeInstanceOf(
      SafeAgentRejection
    );
    mock.mockRejectedValueOnce(Error("network")).mockResolvedValueOnce(response({ message: "Unknown" }, 404));
    await expect(submitAgentJob(getAgentPair(), "HP", "A4", ["png"], vi.fn())).rejects.toThrow(
      "Check the printer queue"
    );
  });
  it("disconnects without touching QZ or browser mode", async () => {
    await configure();
    setPrintMode("QZ_DUAL");
    mock.mockResolvedValueOnce(response({ message: "Disconnected" }));
    await unpairAgent();
    expect(getAgentPair()).toBeNull();
    expect(getPrintMode()).toBe("QZ_DUAL");
  });
});
