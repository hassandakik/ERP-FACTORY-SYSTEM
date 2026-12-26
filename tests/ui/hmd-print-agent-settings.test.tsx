import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HmdPrintAgentSettings } from "@/components/HmdPrintAgentSettings";
import * as renderer from "@/lib/baleLabelPdf";

const PAIR_KEY = "HMD_PRINT_AGENT_PAIR";
const token = "a".repeat(64);
const status = {
  version: "1.0.3",
  active: 0,
  paper: "HP",
  sticker: "Zebra",
  printers: [
    { name: "HP", status: 0 },
    { name: "Zebra", status: 0 },
  ],
};
const agent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const reply = (body: object, code = 200) => new Response(JSON.stringify(body), { status: code });
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  localStorage.clear();
  agent.mockReset();
  vi.stubGlobal("fetch", agent);
});

describe("HMD Print Agent settings", () => {
  it("pairs with an eight-digit code, shows the printers and disconnects", async () => {
    agent.mockImplementation(async (url) => {
      if (url.endsWith("/v1/pair")) return reply({ token });
      return reply(url.endsWith("/v1/status") ? status : { message: "Disconnected." });
    });
    render(<HmdPrintAgentSettings paperFormat="A4" />);
    expect(button("Pair this browser")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("One-time pairing code"), { target: { value: "1234-5678" } });
    fireEvent.click(button("Pair this browser"));
    expect(await screen.findByText("Agent 1.0.3 connected · active jobs: 0")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "A4 paper printer" })).toHaveTextContent("HP");
    expect(button("Test paper")).toBeEnabled();

    fireEvent.click(button("Disconnect"));
    expect(await screen.findByLabelText("One-time pairing code")).toBeVisible();
    expect(localStorage.getItem(PAIR_KEY)).toBeNull();
  });

  it("prints a synthetic test label on the saved sticker printer", async () => {
    localStorage.setItem(PAIR_KEY, JSON.stringify({ token, paper: "HP", sticker: "Zebra" }));
    vi.spyOn(renderer, "buildBaleLabelRasterPages").mockResolvedValue(["cGFnZQ=="]);
    agent.mockImplementation(async (url, init) => {
      if (url.endsWith("/v1/status")) return reply(status);
      const { id } = JSON.parse(String(init.body)) as { id: string };
      return reply({ id, state: "submitted", message: "accepted" });
    });
    render(<HmdPrintAgentSettings paperFormat="A5" />);
    fireEvent.click(button("Test sticker"));
    await waitFor(() => expect(agent.mock.calls.some(([url]) => url.endsWith("/v1/jobs"))).toBe(true));
    const job = agent.mock.calls.find(([url]) => url.endsWith("/v1/jobs"));
    expect(JSON.parse(String(job?.[1].body))).toMatchObject({
      format: "sticker",
      printer: "Zebra",
      pages: ["cGFnZQ=="],
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains an unreachable agent and keeps the pairing", async () => {
    localStorage.setItem(PAIR_KEY, JSON.stringify({ token, paper: "", sticker: "" }));
    agent.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<HmdPrintAgentSettings paperFormat="A4" />);
    expect(button("Save assigned printers")).toBeDisabled();
    fireEvent.click(button("Refresh printers"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Print Agent unavailable");
    expect(localStorage.getItem(PAIR_KEY)).not.toBeNull();
  });
});
