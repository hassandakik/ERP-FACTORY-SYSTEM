import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useMainContentFlag } from "@/hooks/use-main-content-flag";

const FLAG = "data-test-flag";

describe("useMainContentFlag", () => {
  afterEach(() => document.getElementById("main-content")?.remove());

  it("marks #main-content while mounted and removes the mark after the last holder unmounts", () => {
    const main = document.createElement("main");
    main.id = "main-content";
    document.body.appendChild(main);

    const first = renderHook(() => useMainContentFlag(FLAG));
    const second = renderHook(() => useMainContentFlag(FLAG));
    expect(main.getAttribute(FLAG)).toBe("2");
    first.unmount();
    expect(main.getAttribute(FLAG)).toBe("1");
    second.unmount();
    expect(main.hasAttribute(FLAG)).toBe(false);
  });

  it("sets nothing while inactive and follows the active switch", () => {
    const main = document.createElement("main");
    main.id = "main-content";
    document.body.appendChild(main);

    const { rerender, unmount } = renderHook(({ active }) => useMainContentFlag(FLAG, active), {
      initialProps: { active: false },
    });
    expect(main.hasAttribute(FLAG)).toBe(false);
    rerender({ active: true });
    expect(main.getAttribute(FLAG)).toBe("1");
    rerender({ active: false });
    expect(main.hasAttribute(FLAG)).toBe(false);
    unmount();
  });
});
