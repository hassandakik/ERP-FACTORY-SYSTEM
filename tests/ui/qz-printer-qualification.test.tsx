import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QzPrinterQualification } from "@/components/QzPrinterQualification";
import { getHybridA4Printer, getNativeStickerPrinter } from "@/lib/baleLabelFastPrintSettings";
import * as baleLabelPdf from "@/lib/baleLabelPdf";
import { setLabelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import * as labelHtmlHelpers from "@/lib/labelHtmlHelpers";
import type { QualificationFormat } from "@/lib/qzPrinterQualification";
import * as zebraPrint from "@/lib/zebraPrint";

const START = /Compare print speed and quality|Retest speed and quality/;
let clock = 1000;
const setBusy = vi.fn();
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

function show(format: QualificationFormat, over: { credential?: boolean; busy?: boolean } = {}) {
  const printer = format === "sticker" ? "Zebra" : "HP";
  const other = format === "sticker" ? "HP" : "Zebra";
  return render(
    <QzPrinterQualification
      format={format}
      printer={printer}
      other={other}
      credential={over.credential ?? true}
      busy={over.busy ?? false}
      setBusy={setBusy}
    />
  );
}
async function begin(format: QualificationFormat) {
  if (format === "sticker") fireEvent.click(screen.getByRole("checkbox"));
  click(START);
  await screen.findByText(/0 of 4 tests verified/);
}
/** Prints one test label that takes `ms` to come out, then scans and verifies it. */
async function trial(ms: number) {
  click(/^Print (standard|accelerated) test$/);
  const scan = () => screen.queryByLabelText("Scan the printed test barcode");
  await waitFor(() => expect(screen.getByRole("button", { name: "Label finished printing" })).toBeEnabled());
  await waitFor(() => expect(screen.queryByText("Waiting for QZ acceptance…")).toBeNull());
  clock += ms;
  click("Label finished printing");
  expect(screen.getByRole("button", { name: "Physical time recorded" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Verify this test" })).toBeDisabled();
  const reference = /TEST-\d{6}/.exec(document.body.textContent ?? "")?.[0] ?? "";
  const field = scan();
  if (!field) throw new Error("expected the barcode field");
  expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
  fireEvent.change(field, { target: { value: " " + reference + " " } });
  fireEvent.click(screen.getByLabelText(/Correct size and orientation/));
  click("Verify this test");
}

beforeEach(() => {
  localStorage.clear();
  setBusy.mockClear();
  setLabelBannerCompanyScope(1, 1, false);
  zebraPrint.setPrintMode("QZ_DUAL");
  zebraPrint.setAssignedPrinter("paper", "HP");
  zebraPrint.setAssignedPrinter("sticker", "Zebra");
  vi.spyOn(performance, "now").mockImplementation(() => (clock += 1));
  vi.spyOn(zebraPrint, "validateDualPrinters").mockResolvedValue(undefined);
  vi.spyOn(labelHtmlHelpers, "ensureLabelDesignSlotsForPrint").mockResolvedValue(undefined);
  vi.spyOn(baleLabelPdf, "buildBaleLabelPdf").mockResolvedValue("pdf");
  vi.spyOn(baleLabelPdf, "buildNativeStickerZpl").mockResolvedValue("^XA");
  vi.spyOn(zebraPrint, "printLabelRequests").mockImplementation((requests) =>
    Promise.allSettled(requests.map(async (request) => request.beforeSend?.()))
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  setLabelBannerCompanyScope(null, 2, false);
});

describe("Printer qualification", () => {
  it.each([
    ["sticker", "Native thermal ZPL"],
    ["A4", "Accelerated A4 PDF"],
  ] as const)("enables the faster %s format after four verified labels, and can go back", async (format, title) => {
    const saved = () => (format === "sticker" ? getNativeStickerPrinter() : getHybridA4Printer());
    show(format);
    if (format === "sticker") expect(screen.getByRole("button", { name: START })).toBeDisabled();
    await begin(format);
    expect(setBusy).toHaveBeenLastCalledWith(true);
    for (const ms of [3000, 1000, 1000, 3000]) await trial(ms);
    const sent = vi.mocked(zebraPrint.printLabelRequests).mock.calls.map(([[request]]) => "nativeZpl" in request);
    expect(sent).toEqual(format === "sticker" ? [false, true, true, false] : [false, false, false, false]);
    expect(vi.mocked(baleLabelPdf.buildBaleLabelPdf).mock.calls.map((call) => call[3])).toEqual(
      format === "sticker"
        ? [{}, {}]
        : [{}, { hybridA4: true, requireHybridA4: true }, { hybridA4: true, requireHybridA4: true }, {}]
    );
    expect(screen.getByText(/Both accelerated trials were faster/)).toBeInTheDocument();
    expect(saved()).toBe("");
    click("Enable faster printing");
    expect(saved()).toBe(format === "sticker" ? "Zebra" : "HP");
    expect(setBusy).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(title + " — enabled")).toBeInTheDocument();
    expect(screen.getByText(/Last qualified: standard 3\.\d\ds → accelerated 1\.\d\ds/)).toBeInTheDocument();
    click("Use standard PDF");
    expect(saved()).toBe("");
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it("keeps the standard PDF when the other format is not faster", async () => {
    show("A4");
    await begin("A4");
    for (let label = 0; label < 4; label++) await trial(2000);
    expect(screen.getByText("No consistent speed gain. Keep standard PDF enabled.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enable faster printing" })).toBeNull();
    click("Keep standard PDF / close test");
    expect(screen.getByRole("button", { name: START })).toBeEnabled();
    expect(getHybridA4Printer()).toBe("");
  });

  it("stops without resending when a label is refused or cannot use the native format", async () => {
    show("sticker");
    await begin("sticker");
    await trial(3000);
    vi.mocked(baleLabelPdf.buildNativeStickerZpl).mockResolvedValueOnce(null);
    click("Print accelerated test");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This label cannot use native ZPL. Keep the standard PDF. Check the actual printer and queue"
    );
    expect(screen.queryByRole("button", { name: /^Print/ })).toBeNull();
    expect(zebraPrint.printLabelRequests).toHaveBeenCalledTimes(1);
    click("Keep standard PDF / close test");
    click(START);
    await screen.findByText(/0 of 4 tests verified/);
    vi.mocked(zebraPrint.printLabelRequests).mockResolvedValueOnce([
      { status: "rejected", reason: new Error("queue stopped") },
    ]);
    click("Print standard test");
    expect(await screen.findByRole("alert")).toHaveTextContent("queue stopped");
  });

  it("invalidates a test when the company or the printer changes", async () => {
    show("A4");
    await begin("A4");
    click("Print standard test");
    await waitFor(() => expect(screen.queryByText("Waiting for QZ acceptance…")).toBeNull());
    zebraPrint.setAssignedPrinter("paper", "Another printer");
    click("Label finished printing");
    expect(screen.getByRole("alert")).toHaveTextContent("Company or printer assignment changed.");
  });

  it("does not start without a company, a signed connection or while another test runs", async () => {
    const { unmount } = show("A4", { credential: false });
    expect(screen.getByRole("button", { name: START })).toBeDisabled();
    unmount();
    const other = show("A4", { busy: true });
    expect(screen.getByRole("button", { name: START })).toBeDisabled();
    other.unmount();
    setLabelBannerCompanyScope(null, 3, false);
    show("A4");
    click(START);
    await waitFor(() => expect(setBusy).toHaveBeenLastCalledWith(false));
    expect(screen.queryByText(/tests verified/)).toBeNull();
    expect(zebraPrint.validateDualPrinters).not.toHaveBeenCalled();
  });

  it("frees the printers when the page closes during a test", async () => {
    const { unmount } = show("A4");
    await begin("A4");
    unmount();
    expect(setBusy).toHaveBeenLastCalledWith(false);
  });
});
