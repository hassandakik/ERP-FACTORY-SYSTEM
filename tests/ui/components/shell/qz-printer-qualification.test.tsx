/** Qualifying a printer for faster label formats: who may start a comparison, and what a failed start leaves behind. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { QzPrinterQualification } from "@/components/QzPrinterQualification";
import { enableQualifiedPrinter } from "@/lib/baleLabelFastPrintSettings";
import { setLabelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { QUALIFICATION_ORDER, type QualificationSample } from "@/lib/qzPrinterQualification";
import { setAssignedPrinter, setPrintMode } from "@/lib/zebraPrint";
import { renderPage } from "../../pageHarness";

let busy: boolean[];

/** The workstation as Print Settings leaves it: dual QZ printing with HP for paper and Zebra for stickers. */
function setUpWorkstation(qualified?: "A4") {
  setLabelBannerCompanyScope(1, 1, false);
  setPrintMode("QZ_DUAL");
  setAssignedPrinter("paper", "HP");
  setAssignedPrinter("sticker", "Zebra");
  if (qualified)
    enableQualifiedPrinter({ format: "A4", printer: "HP", qualifiedAt: Date.now(), samples: fasterSamples() });
}

function panel(format: "sticker" | "A4", options: { credential?: boolean; qualified?: "A4" } = {}) {
  const [printer, other] = format === "sticker" ? ["Zebra", "HP"] : ["HP", "Zebra"];
  // The harness resets browser storage as it renders, so the workstation is set up before the panel mounts.
  const page = renderPage(<div />);
  setUpWorkstation(options.qualified);
  page.rerender(
    <QzPrinterQualification
      format={format}
      printer={printer}
      other={other}
      credential={options.credential ?? true}
      busy={false}
      setBusy={(value) => busy.push(value)}
    />
  );
  return page;
}

/** Four timed, scanned and checked trials where the accelerated format was clearly faster. */
const fasterSamples = (): QualificationSample[] =>
  QUALIFICATION_ORDER.map((variant, index) => ({
    variant,
    reference: "TEST-10000" + index,
    scannedReference: "TEST-10000" + index,
    qualityConfirmed: true,
    acknowledgeMs: 100,
    outputMs: variant === "standard" ? 2000 : 1300,
  }));

beforeEach(() => {
  busy = [];
});
afterEach(() => {
  setLabelBannerCompanyScope(null, 2, false);
});

describe("QZ printer qualification", () => {
  it("starts a native ZPL comparison only after the operator confirms the printer supports it", async () => {
    const page = panel("sticker");
    expect(screen.getByText("Native thermal ZPL")).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Compare print speed and quality" });
    expect(start).toBeDisabled();

    await page.user.click(screen.getByRole("checkbox", { name: /supports ZPL at 12 dots\/mm/ }));
    expect(start).toBeEnabled();
  });

  it("cannot start without a trusted signing credential", () => {
    panel("A4", { credential: false });
    expect(screen.getByText("Accelerated A4 PDF")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare print speed and quality" })).toBeDisabled();
  });

  it("reports a comparison that cannot start, hands back the busy flag and keeps the standard PDF", async () => {
    // QZ Tray is not trusted on this PC, so the signed connection cannot be made.
    const page = panel("A4");
    await page.user.click(screen.getByRole("button", { name: "Compare print speed and quality" }));

    expect(await screen.findByText("Printer qualification could not start")).toBeInTheDocument();
    await waitFor(() => expect(busy).toEqual([true, false]));
    expect(screen.queryByText("Preparing the comparison…")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare print speed and quality" })).toBeEnabled();
  });

  it("shows the last qualified speeds and switches back to the standard PDF", async () => {
    const page = panel("A4", { qualified: "A4" });
    expect(screen.getByText("Accelerated A4 PDF — enabled")).toBeInTheDocument();
    expect(screen.getByText(/standard 2\.00s → accelerated 1\.30s/)).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Use standard PDF" }));

    expect(screen.getByText("Accelerated A4 PDF")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare print speed and quality" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use standard PDF" })).not.toBeInTheDocument();
  });
});
