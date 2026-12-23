/** Both error screens hand a page file that did not load to the recovery in main.tsx, and nothing else. */
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ObservabilityErrorBoundary } from "@/components/ObservabilityErrorBoundary";
import { markNewerBuildSeen } from "@/lib/newerBuild";

const MISSING_FILE = "Failed to fetch dynamically imported module: /assets/Login-OLD.js";

function Broken({ message }: { message: string }): never {
  throw new TypeError(message);
}

const asked = vi.fn();

describe("page file failure screens", () => {
  beforeEach(() => {
    asked.mockClear();
    vi.stubEnv("DEV", false);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(window, "fetch").mockImplementation(async () => new Response(null, { status: 204 }));
    window.addEventListener("erp:asset-load-failed", asked);
  });
  afterEach(() => {
    window.removeEventListener("erp:asset-load-failed", asked);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ["page", ErrorBoundary],
    ["whole app", ObservabilityErrorBoundary],
  ])("asks for recovery from the %s screen only when a file did not load", (_name, Boundary) => {
    const view = render(
      <Boundary>
        <Broken message="Cannot read properties of undefined" />
      </Boundary>
    );
    expect(asked).not.toHaveBeenCalled();
    view.unmount();
    render(
      <Boundary>
        <Broken message={MISSING_FILE} />
      </Boundary>
    );
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("speaks of a new version only when there is one", () => {
    const page = (
      <ErrorBoundary>
        <Broken message={MISSING_FILE} />
      </ErrorBoundary>
    );
    const view = render(page);
    expect(screen.getByText("This page did not load")).toBeInTheDocument();
    expect(screen.getByTestId("button-reload-chunk")).toBeInTheDocument();
    view.unmount();
    markNewerBuildSeen();
    render(page);
    expect(screen.getByText("New version available")).toBeInTheDocument();
  });
});
