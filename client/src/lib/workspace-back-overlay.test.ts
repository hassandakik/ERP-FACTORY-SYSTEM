import { afterEach, describe, expect, it, vi } from "vitest";
import { hasAnyOpenDialog, ignoredEscape } from "./escape-overlays";
import { backInterruption } from "./workspace-back";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("browser Back overlay dismissal", () => {
  it("ignores a repeated Escape keydown while the key is held", () => {
    expect(ignoredEscape(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    expect(ignoredEscape(new KeyboardEvent("keydown", { key: "Escape", repeat: true }))).toBe(true);
  });

  it("dismisses the top nested menu before its parent dialog", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.dataset.state = "open";
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.dataset.state = "open";
    menu.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      menu.remove();
    });
    dialog.append(menu);
    document.body.append(dialog);

    const interrupt = backInterruption(true);
    expect(interrupt).toBeTypeOf("function");
    interrupt?.();

    expect(menu.isConnected).toBe(false);
    expect(dialog.isConnected).toBe(true);
    expect(hasAnyOpenDialog()).toBe(true);
  });

  it("closes a native dialog even when focus is outside the dialog subtree", () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    const close = vi.fn();
    Object.defineProperty(dialog, "close", { configurable: true, value: close });
    Object.defineProperty(dialog, "requestClose", { configurable: true, value: undefined });
    document.body.append(dialog);
    document.body.tabIndex = -1;
    document.body.focus();

    const interrupt = backInterruption(true);
    expect(interrupt).toBeTypeOf("function");
    interrupt?.();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("does not close a native parent dialog when a nested menu handles Escape", () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    const close = vi.fn();
    Object.defineProperty(dialog, "close", { configurable: true, value: close });
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.dataset.state = "open";
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") menu.remove();
    });
    dialog.append(menu);
    document.body.append(dialog);

    const interrupt = backInterruption(true);
    interrupt?.();

    expect(menu.isConnected).toBe(false);
    expect(dialog.open).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it("does not treat a child of a closed overlay as an active Escape owner", () => {
    const closed = document.createElement("div");
    closed.dataset.state = "closed";
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.dataset.state = "open";
    closed.append(menu);
    document.body.append(closed);

    expect(hasAnyOpenDialog()).toBe(false);
    expect(backInterruption(true)).toBeUndefined();
  });
});
