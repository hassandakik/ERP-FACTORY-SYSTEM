import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineQualifiedUnavailable } from "@/components/OfflineQualifiedUnavailable";

describe("qualified normal-route offline unavailable state", () => {
  it("labels unsupported coverage without rendering an empty success", () => {
    render(
      <OfflineQualifiedUnavailable heading="Accounts">
        Account statements have not been qualified for saved offline use.
      </OfflineQualifiedUnavailable>
    );
    expect(screen.getByRole("heading", { name: "Accounts" })).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent("This page is unavailable offline.");
    expect(screen.getByText(/statements have not been qualified/)).toBeTruthy();
  });
});
