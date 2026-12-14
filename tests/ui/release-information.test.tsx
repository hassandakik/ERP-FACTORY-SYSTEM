import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ReleaseInformation } from "@/components/sidebar/ReleaseInformation";
import releaseHistory from "@/lib/releaseHistory.json";
import { resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";

describe("ERP release information", () => {
  beforeEach(() => setInterfaceLanguage("en"));
  afterEach(() => resetInterfaceLanguage());

  it("displays the current Git-tracked version and opens its release history", async () => {
    const current = releaseHistory[0];
    render(<ReleaseInformation />);
    const trigger = screen.getByRole("button", { name: `Version ${current.version}, release history` });
    expect(trigger).toHaveTextContent(`v${current.version}`);
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: `Dakzo Systems · v${current.version}` });
    expect(await within(dialog).findByText(current.changes[0])).toBeVisible();
    expect(within(dialog).getByText("Git commit")).toBeVisible();
    expect(within(dialog).getByText("Build time (UTC)")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close dialog" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
