/** What the user sees when a page breaks, or when an update removed the page's files. */
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { renderPage } from "../../pageHarness";

let failure: unknown;

function Screen() {
  if (failure !== null) throw failure;
  return <p>Screen contents</p>;
}

function screenIn(resetKey = "/stock") {
  return (
    <ErrorBoundary resetKey={resetKey}>
      <Screen />
    </ErrorBoundary>
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("A page that breaks", () => {
  it("shows the reason and recovers with Try again", async () => {
    failure = new Error("Rate is missing");
    const page = renderPage(screenIn());
    expect(screen.getByText("Something went wrong on this page")).toBeInTheDocument();
    expect(screen.getByText("Rate is missing")).toBeInTheDocument();
    failure = null;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Screen contents")).toBeInTheDocument();
  });

  it("recovers by itself when another page is opened", () => {
    failure = new Error("Rate is missing");
    const page = renderPage(screenIn("/stock"));
    failure = null;
    page.rerender(screenIn("/daybook"));
    expect(screen.getByText("Screen contents")).toBeInTheDocument();
  });

  it.each([
    ["text", "Plain failure", "Plain failure"],
    ["an object with a message", { message: "From a library" }, "From a library"],
    ["an object with only a stack", { stack: "Failure at line 1\nat line 2" }, "Failure at line 1"],
  ])("shows %s thrown instead of an error", (_kind, thrown, shown) => {
    failure = thrown;
    renderPage(screenIn());
    expect(screen.getByText(shown)).toBeInTheDocument();
  });

  it("goes back to the previous page", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    failure = new Error("Rate is missing");
    const page = renderPage(screenIn());
    await page.user.click(screen.getByRole("button", { name: "Go back" }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe("A page whose files cannot be loaded", () => {
  it("offers a reload while connected", () => {
    failure = new Error("Failed to fetch dynamically imported module: /assets/Stock.js");
    renderPage(screenIn());
    expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong on this page")).not.toBeInTheDocument();
  });

  it("explains that the page was never saved for offline use", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    failure = "Loading chunk 12 failed";
    renderPage(screenIn());
    expect(screen.getByText("Page not available offline")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload page" })).not.toBeInTheDocument();
  });
});
