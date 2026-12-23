/** Remote support runs only while the user is signed in; an expired session stops all of it. */
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RemoteSupportRuntime } from "@/components/RemoteSupportRuntime";
import { markRemoteSupportAuthLost } from "@/components/remote-support-auth-lifecycle";
import { renderPage } from "../pageHarness";
import { CONTROL, buildControlSession, openRemoteSupportWorld } from "./remoteSupportWorld";

beforeEach(openRemoteSupportWorld);
afterEach(() => vi.unstubAllGlobals());

it("shows the support indicator, then shuts down for good once the sign-in is lost", async () => {
  const session = buildControlSession({
    targetTabId: "tab-elsewhere",
    capabilities: { mouse: true, keyboard: false, browserTabOnly: true },
  });
  const page = renderPage(<RemoteSupportRuntime />, {
    api: (api) => api.post(`${CONTROL}/tab-heartbeat`, { session }),
  });
  expect(await screen.findByTestId("remote-support-active-indicator")).toBeInTheDocument();
  act(() => markRemoteSupportAuthLost());
  await waitFor(() => expect(screen.queryByTestId("remote-support-active-indicator")).not.toBeInTheDocument());
  const calls = page.api.calls.length;
  page.rerender(<div />);
  page.rerender(<RemoteSupportRuntime />);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(page.api.calls).toHaveLength(calls);
});
