import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { installIosWorkspaceBack } from "./ios-workspace-back";

let uninstall: (() => void) | undefined;
const back = vi.fn();

function begin(x: number, y = 200, id = 1, count = 1) {
  const touches = Array.from({ length: count }, (_, index) => ({
    identifier: index === 0 ? id : id + index,
    clientX: x,
    clientY: y,
  }));
  fireEvent.touchStart(document, { touches });
}

function end(x: number, y = 200, id = 1) {
  fireEvent.touchEnd(document, {
    touches: [],
    changedTouches: [{ identifier: id, clientX: x, clientY: y }],
  });
}

afterEach(() => {
  uninstall?.();
  uninstall = undefined;
  document.documentElement.dir = "ltr";
  Reflect.deleteProperty(document.documentElement, "clientWidth");
  window.removeEventListener("workspace:system-back", back);
  back.mockClear();
});

describe("native iOS leading-edge Back gesture", () => {
  beforeEach(() => {
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 390 });
    window.addEventListener("workspace:system-back", back);
    uninstall = installIosWorkspaceBack(document);
  });

  it("recognizes a decisive leading-edge swipe in LTR", () => {
    begin(10);
    end(110);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("recognizes the mirrored leading edge in RTL", () => {
    document.documentElement.dir = "rtl";
    begin(380);
    end(280);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("does not treat the physical left edge as the leading edge in RTL", () => {
    document.documentElement.dir = "rtl";
    begin(10);
    end(110);
    expect(back).not.toHaveBeenCalled();
  });

  it("ignores short, vertical, multi-touch and cancelled gestures", () => {
    begin(10);
    end(50);
    begin(10);
    end(100, 260);
    begin(10, 200, 1, 2);
    end(120);
    begin(10);
    fireEvent.touchCancel(document);
    end(120);
    expect(back).not.toHaveBeenCalled();
  });

  it("resets an in-progress gesture when the document becomes hidden", () => {
    begin(10);
    document.dispatchEvent(new Event("visibilitychange"));
    end(120);
    expect(back).not.toHaveBeenCalled();
  });
});
