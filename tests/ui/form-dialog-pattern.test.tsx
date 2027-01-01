import { defined } from "@shared/defined";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ConfirmHost } from "@/components/ConfirmHost";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredText } from "@/components/form-dialog/formSchemas";
import { serverFieldErrors } from "@/components/form-dialog/serverFieldErrors";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { PhoneSheetDialogs } from "@/components/ui/phone-sheet";
import { translateInterfaceTree } from "../../client/src/components/ApplicationInterfaceTranslator";
import { apiRequest } from "@/lib/queryClient";
import { installFakeApi, respond } from "./fakeApi";

const schema = z.object({ name: requiredText(), qty: numberText({ positive: true }) });
type Values = z.infer<typeof schema>;

function Harness({
  onSubmit,
  pending = false,
  submitKey,
}: {
  onSubmit: (values: Values) => unknown;
  pending?: boolean;
  submitKey?: "enter" | "ctrl-enter" | "none";
}) {
  const [open, setOpen] = useState(true);
  const form = useFormDialogForm(schema, { name: "", qty: "" });
  return (
    <>
      <span data-testid="state">{open ? "open" : "closed"}</span>
      <button type="button" data-testid="button-open" onClick={() => setOpen(true)}>
        Open
      </button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title="Add item"
        description="Name and quantity."
        pending={pending}
        submitKey={submitKey}
        onSubmit={async (values) => {
          await onSubmit(values);
          setOpen(false);
        }}
        contentTestId="dialog-add-item"
        submit={{ testId: "button-save-item" }}
        cancel={{ testId: "button-cancel-item" }}
      >
        <FormTextField control={form.control} name="name" label="Name" required testId="input-name" />
        <FormNumberField control={form.control} name="qty" label="Quantity" testId="input-qty" />
        <button data-testid="button-show-details">Show details</button>
      </FormDialog>
    </>
  );
}

const PHONE_WIDTH = 390;
function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

afterEach(() => {
  cleanup();
  setViewportWidth(1280);
});

describe("FormDialog pattern", () => {
  it("starts empty again after a save when the same dialog is reopened", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("input-name"), "Shoes");
    await user.type(screen.getByTestId("input-qty"), "4");
    await user.click(screen.getByTestId("button-save-item"));
    await waitFor(() => expect(screen.getByTestId("state").textContent).toBe("closed"));
    expect(onSubmit).toHaveBeenCalledWith({ name: "Shoes", qty: "4" });

    await user.click(screen.getByTestId("button-open"));
    expect((screen.getByTestId("input-name") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("input-qty") as HTMLInputElement).value).toBe("");
  });

  it("shows each validation message under its field, labelled and described, and does not submit", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const user = userEvent.setup();
    // Invalid values keep the submit button disabled; a message appears as each field is left.
    expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByTestId("input-name"));
    await user.click(screen.getByTestId("input-qty"));
    // Enter in a field validates everything and moves focus to the first invalid field.
    await user.keyboard("{Enter}");

    const name = screen.getByTestId("input-name");
    expect(
      await screen.findByText("This field is required.", {
        selector: `#${name.getAttribute("aria-describedby")?.split(" ")[1]}`,
      })
    ).toBeTruthy();
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText(/Name/)).toBe(name);
    expect(document.activeElement).toBe(name);
    expect(screen.getAllByText("This field is required.")).toHaveLength(2);
    expect(onSubmit).not.toHaveBeenCalled();
    expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(true);

    await user.type(name, "Bolt");
    await user.type(screen.getByTestId("input-qty"), "0");
    expect(await screen.findByText("Enter a number greater than zero.")).toBeTruthy();
    await user.clear(screen.getByTestId("input-qty"));
    await user.type(screen.getByTestId("input-qty"), "2.5");
    await waitFor(() => expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByTestId("button-save-item"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: "Bolt", qty: "2.5" }));
    expect(screen.getByTestId("state").textContent).toBe("closed");
  });

  it("saves only from its own button, not from another button that stands in the form", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("input-name"), "Shoes");
    await user.type(screen.getByTestId("input-qty"), "2");
    await user.click(screen.getByTestId("button-show-details"));
    expect(screen.getByTestId("state")).toHaveTextContent("open");
    await user.click(screen.getByTestId("button-save-item"));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("closed"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("can keep Enter from saving, or ask for Ctrl+Enter", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<Harness onSubmit={onSubmit} submitKey="none" />);
    await user.type(screen.getByTestId("input-name"), "Shirts");
    await user.type(screen.getByTestId("input-qty"), "2{Enter}{Control>}{Enter}{/Control}");
    expect(onSubmit).not.toHaveBeenCalled();
    unmount();

    render(<Harness onSubmit={onSubmit} submitKey="ctrl-enter" />);
    await user.type(screen.getByTestId("input-name"), "Shirts");
    await user.type(screen.getByTestId("input-qty"), "2{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    await user.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: "Shirts", qty: "2" }));
  });

  it("lets a form opened with valid values be saved straight away, and submits on Enter after fast typing", async () => {
    const onSubmit = vi.fn();
    function Prefilled() {
      const form = useFormDialogForm(schema, { name: "", qty: "" });
      return (
        <FormDialog
          open
          onOpenChange={() => undefined}
          form={form}
          title="Edit item"
          resetValues={{ name: "Bolt", qty: "4" }}
          onSubmit={onSubmit}
          submit={{ testId: "button-save-item" }}
        >
          <FormTextField control={form.control} name="name" label="Name" testId="input-name" />
          <FormNumberField control={form.control} name="qty" label="Quantity" testId="input-qty" />
        </FormDialog>
      );
    }
    render(<Prefilled />);
    await waitFor(() => expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(false));
    const user = userEvent.setup();
    await user.type(screen.getByTestId("input-qty"), "2{Enter}");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: "Bolt", qty: "42" }));
  });

  it("translates the validation messages into Arabic and French", async () => {
    render(<Harness onSubmit={vi.fn()} />);
    await userEvent.setup().click(screen.getByTestId("input-qty"));
    const dialog = await screen.findByTestId("dialog-add-item");
    await screen.findAllByText("This field is required.");
    translateInterfaceTree(dialog, "ar");
    expect(dialog.textContent).toContain("هذا الحقل مطلوب.");
    translateInterfaceTree(dialog, "fr");
    expect(dialog.textContent).toContain("Ce champ est obligatoire.");
  });

  it("disables the submit button while the submit is pending and while the caller is pending", async () => {
    let release: () => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    render(<Harness onSubmit={onSubmit} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("input-name"), "Bolt");
    await user.type(screen.getByTestId("input-qty"), "3");
    await user.click(screen.getByTestId("button-save-item"));
    await waitFor(() => expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByTestId("button-save-item").textContent).toContain("Saving…");
    expect((screen.getByTestId("button-cancel-item") as HTMLButtonElement).disabled).toBe(true);
    // A second click while pending does nothing.
    fireEvent.submit(
      defined(screen.getByTestId("button-save-item").closest("form"), "...d('button-save-item').closest('form')")
    );
    await act(async () => release());
    expect(onSubmit).toHaveBeenCalledTimes(1);

    cleanup();
    render(<Harness onSubmit={vi.fn()} pending />);
    expect((screen.getByTestId("button-save-item") as HTMLButtonElement).disabled).toBe(true);
  });

  it("puts a refused write's 400 field errors on the fields and other errors above the actions", async () => {
    const api = installFakeApi();
    api.post("/api/items", ({ body }) =>
      (body as Values).name === "Taken"
        ? respond(400, {
            code: "REQUEST_VALIDATION_FAILED",
            message: "Invalid request",
            errors: [{ location: "body", path: "name", code: "custom", message: "That name is already used." }],
          })
        : respond(500, { message: "Database unavailable" })
    );
    const submit = async (values: Values) => {
      await apiRequest("POST", "/api/items", values);
    };
    render(<Harness onSubmit={submit} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("input-name"), "Taken");
    await user.type(screen.getByTestId("input-qty"), "1");
    await user.click(screen.getByTestId("button-save-item"));
    expect(await screen.findByText("That name is already used.")).toBeTruthy();
    expect(screen.getByTestId("input-name").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByTestId("input-name"));
    expect(screen.queryByTestId("form-dialog-error")).toBeNull();
    expect(screen.getByTestId("state").textContent).toBe("open");

    await user.clear(screen.getByTestId("input-name"));
    await user.type(screen.getByTestId("input-name"), "Fresh");
    await user.click(screen.getByTestId("button-save-item"));
    expect((await screen.findByTestId("form-dialog-error")).textContent).toBe("Database unavailable");
    expect(screen.getByTestId("state").textContent).toBe("open");
  });

  it("reads validateRequest and single-field refusals but ignores other statuses and locations", () => {
    expect(
      serverFieldErrors({
        status: 422,
        errors: [
          { location: "params", path: "id", message: "bad id" },
          { location: "body", path: "lines.0.qty", message: "too many" },
        ],
      })
    ).toEqual([{ field: "lines.0.qty", message: "too many" }]);
    expect(serverFieldErrors({ status: 400, field: "code", message: "Code exists" })).toEqual([
      { field: "code", message: "Code exists" },
    ]);
    expect(serverFieldErrors({ status: 500, field: "code", message: "x" })).toEqual([]);
  });

  it("asks before discarding unsaved changes and keeps the dialog open on Keep editing", async () => {
    render(
      <>
        <ConfirmHost />
        <Harness onSubmit={vi.fn()} />
      </>
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId("button-cancel-item"));
    // Nothing typed: closes without asking.
    expect(screen.getByTestId("state").textContent).toBe("closed");
    cleanup();

    render(
      <>
        <ConfirmHost />
        <Harness onSubmit={vi.fn()} />
      </>
    );
    await user.type(screen.getByTestId("input-name"), "Half done");
    await user.keyboard("{Escape}");
    const prompt = await screen.findByTestId("dialog-confirm-action");
    expect(within(prompt).getByText("Discard unsaved changes?")).toBeTruthy();
    await user.click(within(prompt).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByTestId("state").textContent).toBe("open");
    expect((screen.getByTestId("input-name") as HTMLInputElement).value).toBe("Half done");

    await user.click(screen.getByTestId("button-cancel-item"));
    await user.click(
      within(await screen.findByTestId("dialog-confirm-action")).getByRole("button", { name: "Discard" })
    );
    await waitFor(() => expect(screen.getByTestId("state").textContent).toBe("closed"));
  });

  it("opens as a full-height phone sheet with the actions pinned in the phone layout", () => {
    setViewportWidth(PHONE_WIDTH);
    render(
      <PhoneSheetDialogs>
        <Harness onSubmit={vi.fn()} />
      </PhoneSheetDialogs>
    );
    const content = screen.getByTestId("dialog-add-item");
    expect(content.getAttribute("data-phone-sheet")).toBe("true");
    expect(content.className).toContain("min-h-[calc(var(--erp-visual-viewport-height");
    expect(content.querySelector('[data-slot="dialog-footer"]')?.className).toContain("sticky");
    expect(content.querySelector("form")).not.toBeNull();
  });
});
