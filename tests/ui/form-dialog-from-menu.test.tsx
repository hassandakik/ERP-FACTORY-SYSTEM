import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function MenuWithForm() {
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(z.object({ name: requiredText() }), { name: "" });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>Groups</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Create group</DropdownMenuItem>
          <DropdownMenuItem>Refresh</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog open={open} onOpenChange={setOpen} form={form} title="New group" onSubmit={() => undefined}>
        <FormTextField control={form.control} name="name" label="Name" testId="input-name" />
      </FormDialog>
    </>
  );
}

/** Radix hands focus back in a timer after the menu has closed. */
const menuFocusSettled = () => new Promise((resolve) => setTimeout(resolve, 50));

/** jsdom runs no animations; report one on a closed menu, so it stays on the page as in a browser. */
function fadeMenusOut() {
  const original = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = original(element, pseudo);
    if (element.getAttribute("role") === "menu") {
      // A live value, as in a browser: Radix keeps the style object and reads it again on closing.
      Object.defineProperty(style, "animationName", {
        configurable: true,
        get: () => (element.getAttribute("data-state") === "closed" ? "fade-out" : "none"),
      });
    }
    return style;
  });
}

describe("a form dialog opened from a menu", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens without an error on the field the user has not reached yet", async () => {
    const user = userEvent.setup();
    render(<MenuWithForm />);
    await user.click(screen.getByRole("button", { name: "Groups" }));
    await user.click(await screen.findByRole("menuitem", { name: "Create group" }));
    const name = await screen.findByTestId("input-name");
    await menuFocusSettled();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.queryByText("This field is required.")).toBeNull();
  });

  it("keeps the cursor in the field while the menu fades out under the dialog", async () => {
    const user = userEvent.setup();
    fadeMenusOut();
    render(<MenuWithForm />);
    await user.click(screen.getByRole("button", { name: "Groups" }));
    const item = await screen.findByRole("menuitem", { name: "Create group" });
    await user.click(item);
    const name = await screen.findByTestId("input-name");
    // The menu is still on the page; the dialog now covers the pointer.
    expect(item.isConnected).toBe(true);
    fireEvent.pointerLeave(item, { pointerType: "mouse" });
    await menuFocusSettled();
    expect(document.activeElement).toBe(name);
    expect(screen.queryByText("This field is required.")).toBeNull();
  });

  it("still returns focus to the menu button when no dialog opened", async () => {
    const user = userEvent.setup();
    render(<MenuWithForm />);
    const trigger = screen.getByRole("button", { name: "Groups" });
    await user.click(trigger);
    await user.click(await screen.findByRole("menuitem", { name: "Refresh" }));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
