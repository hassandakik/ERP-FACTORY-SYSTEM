/**
 * The Tracking hub's default Containers OTW tab mounts through the
 * TrackingContainersTab recovery boundary, not the bare containers page.
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-hub-query-state", () => ({ useHubQueryState: () => ["containers-otw", vi.fn()] }));
vi.mock("@/pages/tracking/TrackingContainersTab", () => ({
  default: () => <div data-testid="tracking-containers-boundary" />,
}));
vi.mock("@/pages/git-containers/GITContainers", () => ({ default: () => <div data-testid="bare-git-containers" /> }));
vi.mock("@/pages/git-mockup/GITMockup", () => ({ default: () => null }));
vi.mock("@/pages/transporterstatement/TransporterStatement", () => ({ default: () => null }));

import TrackingHub from "@/pages/hub/TrackingHub";

describe("Tracking hub", () => {
  it("opens Containers OTW inside the recovery boundary", async () => {
    render(<TrackingHub />);
    expect(await screen.findByTestId("tracking-containers-boundary")).toBeInTheDocument();
    expect(screen.queryByTestId("bare-git-containers")).not.toBeInTheDocument();
  });
});
