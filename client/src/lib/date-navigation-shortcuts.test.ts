import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "@shared/defined";
import { registerEditCheck } from "./escape-guards";
import { registerDateNavigation } from "./date-navigation-shortcuts";

const cleanups: (() => void)[] = [];
function target(primary = false) {
  const element = document.createElement("div");
  element.tabIndex = 0;
  document.body.append(element);
  const onStep = vi.fn();
  const onOpenJump = vi.fn();
  const remove = registerDateNavigation({ element, primary, onStep, onOpenJump });
  cleanups.push(remove);
  return { element, onStep, onOpenJump, remove };
}
function key(key: string, init: KeyboardEventInit = {}, element: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
}
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  document.body.replaceChildren();
});

describe("scoped date shortcuts", () => {
  it("supports minus, plus, equals and numpad without invoking another listener", () => {
    const a = target();
    const legacy = vi.fn();
    window.addEventListener("keydown", legacy);
    try {
      expect(key("-").defaultPrevented).toBe(true);
      key("+", { shiftKey: true });
      key("=");
      key("+", { code: "NumpadAdd" });
      key("-", { code: "NumpadSubtract" });
      expect(a.onStep.mock.calls).toEqual([[-1], [1], [1], [1], [-1]]);
      expect(legacy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", legacy);
    }
  });

  it("does not hijack modified keys, held keys, IME, or prevented events", () => {
    const a = target();
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { repeat: true },
      { isComposing: true },
    ]) {
      expect(key("+", init).defaultPrevented).toBe(false);
    }
    expect(a.onStep).not.toHaveBeenCalled();
    expect(a.onOpenJump).not.toHaveBeenCalled();
  });

  it("protects text, numbers, date input, selects, notes, grids, and explicit ignore zones", () => {
    const a = target();
    for (const html of [
      '<input type="number">',
      '<input type="date">',
      "<textarea></textarea>",
      "<select></select>",
      '<div contenteditable="true"><span></span></div>',
      '<div role="grid"><span></span></div>',
      "<div data-date-navigation-ignore><span></span></div>",
    ]) {
      a.element.innerHTML = html;
      const element = a.element.querySelector("span") ?? defined(a.element.firstElementChild, "the protected element");
      expect(key("-", {}, element).defaultPrevented).toBe(false);
      expect(key("F2", {}, element).defaultPrevented).toBe(false);
    }
    expect(a.onStep).not.toHaveBeenCalled();
    expect(a.onOpenJump).not.toHaveBeenCalled();
  });

  it("handles keypad codes after a dropdown closes", () => {
    const a = target();
    const trigger = document.createElement("button");
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-expanded", "false");
    a.element.append(trigger);
    key("Add", { code: "NumpadAdd" }, trigger);
    key("Subtract", { code: "NumpadSubtract" }, trigger);
    trigger.setAttribute("aria-expanded", "true");
    key("+", {}, trigger);
    expect(a.onStep.mock.calls).toEqual([[1], [-1]]);
  });

  it("protects visible dialogs and unsaved edits", () => {
    const a = target();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    key("+");
    key("F2");
    dialog.remove();
    const unregister = registerEditCheck(() => true);
    try {
      key("-");
      key("F2");
    } finally {
      unregister();
    }
    expect(a.onStep).not.toHaveBeenCalled();
    expect(a.onOpenJump).not.toHaveBeenCalled();
  });

  it("dispatches to exactly one focused or primary filter and ignores hidden filters", () => {
    const a = target(true);
    const b = target();
    key("F2");
    expect(a.onOpenJump).toHaveBeenCalledTimes(1);
    expect(b.onOpenJump).not.toHaveBeenCalled();
    key("+", {}, b.element);
    expect(b.onStep).toHaveBeenCalledWith(1);
    a.element.hidden = true;
    key("-");
    expect(b.onStep).toHaveBeenLastCalledWith(-1);
    b.remove();
    expect(key("+").defaultPrevented).toBe(false);
  });

  it("does nothing for ambiguous targets and unregisters on cleanup", () => {
    const a = target();
    const b = target();
    expect(key("+").defaultPrevented).toBe(false);
    expect(key("F2").defaultPrevented).toBe(false);
    a.remove();
    key("F2");
    expect(b.onOpenJump).toHaveBeenCalledTimes(1);
    b.remove();
    expect(key("-").defaultPrevented).toBe(false);
  });
});
