/**
 * Small helpers shared by the Factory invoice and customer page tests.
 */
import { defined } from "@shared/defined";
import { screen } from "@testing-library/react";
import type { FakeApi } from "../../fakeApi";
import type { RenderedPage } from "../../pageHarness";

export const FACTORY_AXE = {
  disableRules: ["region", "landmark-one-main", "page-has-heading-one"],
  reason: "screens render outside the app shell",
};

/**
 * Serve a binary file (PDF / xlsx bytes) for `path`: the fake API only answers
 * JSON, so wrap its fetch for this one path and delegate everything else.
 */
export function serveFile(api: FakeApi, path: string, text: string, contentType: string): void {
  const inner = api.fetch.getMockImplementation();
  api.fetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(url, "http://localhost");
    if (parsed.pathname + parsed.search === path) {
      return new Response(text, {
        status: 200,
        headers: { "Content-Type": contentType },
      });
    }
    return defined(inner, "inner")(input, init);
  });
}

/** Choose an option from a Radix select by its accessible name. */
export async function choose(page: RenderedPage, combobox: string | HTMLElement, option: string): Promise<void> {
  const trigger = typeof combobox === "string" ? screen.getByRole("combobox", { name: combobox }) : combobox;
  await page.user.click(trigger);
  await page.user.click(await screen.findByRole("option", { name: option }));
}
