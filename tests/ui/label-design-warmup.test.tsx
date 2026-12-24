/** Label printing is made ready in the background, only for the company that is really open. */
import { useState } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import * as warmup from "@/lib/baleLabelWarmup";
import { setLabelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { renderPage } from "./pageHarness";

/** The company the page harness opens. */
const COMPANY = 1;

function Labels({ warm }: { warm: boolean }) {
  const [printing, setPrinting] = useState(warm);
  const { colors } = useLabelDesignColors(printing);
  return (
    <>
      <p>{colors.map((color) => color.label).join()}</p>
      <button onClick={() => setPrinting(true)}>Print labels</button>
    </>
  );
}
const open = (warm: boolean) =>
  renderPage(<Labels warm={warm} />, {
    route: "/",
    api: (api) => api.get("/api/factory/label-design-colors", []),
  });
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));

afterEach(() => {
  setLabelBannerCompanyScope(null, 0, false);
  vi.restoreAllMocks();
});

describe("label printing warm-up", () => {
  it("starts where labels are printed, and a failure never reaches the page", async () => {
    const warm = vi.spyOn(warmup, "warmFactoryLabelPrinting").mockImplementation(() => {
      throw new Error("QZ missing");
    });
    const page = open(true);
    await waitFor(() => expect(warm).toHaveBeenCalled());
    await waitFor(() => expect(page.container.querySelector("p")).toHaveTextContent(/^$/));
  });

  it("stays off on a page that does not print, and while the company is being switched", async () => {
    const warm = vi.spyOn(warmup, "warmFactoryLabelPrinting").mockImplementation(() => undefined);
    const page = open(false);
    await settle();
    setLabelBannerCompanyScope(COMPANY, 99, true);
    await page.user.click(screen.getByRole("button", { name: "Print labels" }));
    await settle();
    expect(warm).not.toHaveBeenCalled();
  });

  it.each([
    ["another company opens", 8, false],
    ["the company is being switched", COMPANY, true],
  ])("is dropped when %s before it starts", async (_why, company, transitioning) => {
    const warm = vi.spyOn(warmup, "warmFactoryLabelPrinting").mockImplementation(() => undefined);
    open(true);
    setLabelBannerCompanyScope(company, 99, transitioning);
    await settle();
    expect(warm).not.toHaveBeenCalled();
  });
});
