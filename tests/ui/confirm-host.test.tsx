/**
 * ConfirmHost replaces the browser's blocking window.confirm/prompt with the
 * app's own dialog (client/src/components/ConfirmHost.tsx).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ConfirmHost, confirmAction, promptText } from "@/components/ConfirmHost";

afterEach(() => cleanup());

function confirmButton() {
  return screen.getByRole("button", { name: "Confirm" });
}

describe("ConfirmHost", () => {
  it("resolves true on confirm and false on cancel", async () => {
    render(<ConfirmHost />);

    let first!: Promise<boolean>;
    act(() => {
      first = confirmAction({ title: "Delete this link?", tone: "destructive" });
    });
    expect(await screen.findByText("Delete this link?")).toBeTruthy();
    fireEvent.click(confirmButton());
    await expect(first).resolves.toBe(true);

    let second!: Promise<boolean>;
    act(() => {
      second = confirmAction({ title: "Delete this group?" });
    });
    expect(await screen.findByText("Delete this group?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(second).resolves.toBe(false);
  });

  it("shows queued requests one at a time, and confirming one does not dismiss the next", async () => {
    render(<ConfirmHost />);

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = confirmAction({ title: "First request" });
      second = confirmAction({ title: "Second request" });
    });
    expect(await screen.findByText("First request")).toBeTruthy();
    expect(screen.queryByText("Second request")).toBeNull();

    fireEvent.click(confirmButton());
    await expect(first).resolves.toBe(true);
    expect(await screen.findByText("Second request")).toBeTruthy();

    fireEvent.click(confirmButton());
    await expect(second).resolves.toBe(true);
  });

  it("keeps confirm disabled until the required phrase is typed", async () => {
    render(<ConfirmHost />);

    let result!: Promise<boolean>;
    act(() => {
      result = confirmAction({ title: "Change setup", requirePhrase: "CHANGE SP SETUP" });
    });
    await screen.findByText("Change setup");
    expect(confirmButton().hasAttribute("disabled")).toBe(true);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "CHANGE SP SETUP" } });
    await waitFor(() => expect(confirmButton().hasAttribute("disabled")).toBe(false));
    fireEvent.click(confirmButton());
    await expect(result).resolves.toBe(true);
  });

  it("returns the trimmed answer from promptText once it meets the minimum length", async () => {
    render(<ConfirmHost />);

    let answer!: Promise<string | null>;
    act(() => {
      answer = promptText({ title: "Reason", label: "Why?", minLength: 5 });
    });
    const input = await screen.findByTestId("input-prompt-text");
    fireEvent.change(input, { target: { value: "  abc " } });
    expect(confirmButton().hasAttribute("disabled")).toBe(true);

    fireEvent.change(input, { target: { value: "  wrong rate entered  " } });
    await waitFor(() => expect(confirmButton().hasAttribute("disabled")).toBe(false));
    fireEvent.click(confirmButton());
    await expect(answer).resolves.toBe("wrong rate entered");
  });

  it("keeps consecutive answers separate and cancels pending requests on unmount", async () => {
    const app = render(<ConfirmHost />);
    let a!: Promise<string | null>, b!: Promise<string | null>, c!: Promise<boolean>;
    act(() => {
      a = promptText({ title: "First", label: "First answer" });
      b = promptText({ title: "Second", label: "Second answer" });
      c = confirmAction({ title: "Third" });
    });
    fireEvent.change(await screen.findByLabelText("First answer"), { target: { value: "private" } });
    fireEvent.click(confirmButton());
    await expect(a).resolves.toBe("private");
    expect(((await screen.findByLabelText("Second answer")) as HTMLInputElement).value).toBe("");
    expect(confirmButton().hasAttribute("disabled")).toBe(true);
    app.unmount();
    await expect(b).resolves.toBeNull();
    await expect(c).resolves.toBe(false);
  });

  it("delivers a single cancellation on click or Escape", async () => {
    const cancel = vi.fn(),
      change = vi.fn();
    render(<ConfirmDialog open title="Review" onConfirm={vi.fn()} onCancel={cancel} onOpenChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(change).toHaveBeenCalledTimes(2);
  });

  it("ignores completion of an older dialog after reopening", async () => {
    let resolve!: () => void;
    const task = new Promise<void>((done) => {
      resolve = done;
    });
    const change = vi.fn(),
      submit = vi.fn(() => task);
    const dialog = (open: boolean) => (
      <ConfirmDialog open={open} title="Review" onConfirm={submit} onOpenChange={change} />
    );
    const app = render(dialog(true));
    fireEvent.click(confirmButton());
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancel" }).hasAttribute("disabled")).toBe(true);
    app.rerender(dialog(false));
    app.rerender(dialog(true));
    await act(async () => {
      resolve();
      await task;
    });
    expect(change).not.toHaveBeenCalled();
    expect(confirmButton().hasAttribute("disabled")).toBe(false);
  });

  it("requires the phrase before the second step and allows retry after a failed write", async () => {
    const submit = vi.fn().mockRejectedValueOnce(new Error("Review expired")).mockResolvedValueOnce(undefined);
    const change = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Restricted change"
        requirePhrase="REVIEW"
        doubleConfirm={{ title: "Final review", confirmText: "Apply" }}
        onConfirm={submit}
        onOpenChange={change}
      />
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "wrong" } });
    fireEvent.click(confirmButton());
    expect(screen.queryByText("Final review")).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "REVIEW" } });
    fireEvent.click(confirmButton());
    expect(submit).not.toHaveBeenCalled();
    const apply = await screen.findByRole("button", { name: "Apply" });
    fireEvent.click(apply);
    expect((await screen.findByRole("alert")).textContent).toBe("Review expired");
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(apply);
    await waitFor(() => expect(change).toHaveBeenCalledWith(false));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("shows routine record details without requesting text", async () => {
    render(<ConfirmHost />);
    let result!: Promise<boolean>;
    act(() => {
      result = confirmAction({
        title: "Remove allocation?",
        details: [
          { label: "Voucher", value: 31 },
          { label: "Voucher", value: 32 },
        ],
      });
    });
    expect(await screen.findByText("31")).toBeTruthy();
    expect(screen.getByText("32")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await expect(result).resolves.toBe(false);
  });

  it("treats a request with no mounted host as cancelled", async () => {
    await expect(confirmAction({ title: "Nobody is listening" })).resolves.toBe(false);
    await expect(promptText({ title: "Nobody", label: "x" })).resolves.toBeNull();
  });
});
