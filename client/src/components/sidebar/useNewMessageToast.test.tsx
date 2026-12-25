// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useToast } from "@/hooks/use-toast";
import { useNewMessageToast } from "./useNewMessageToast";

function renderWithCount(initial: number) {
  return renderHook(
    ({ count }) => {
      useNewMessageToast(count);
      return useToast();
    },
    { initialProps: { count: initial } }
  );
}

describe("useNewMessageToast", () => {
  beforeEach(() => {
    const { result, unmount } = renderHook(() => useToast());
    act(() => result.current.dismiss());
    unmount();
  });

  it("stays silent for the first count and when messages are read", () => {
    const { result, rerender } = renderWithCount(3);
    rerender({ count: 1 });
    expect(result.current.toasts.filter((shown) => shown.open)).toEqual([]);
  });

  it("announces a rise in unread messages, in the singular and the plural", () => {
    const { result, rerender } = renderWithCount(0);
    rerender({ count: 1 });
    expect(result.current.toasts[0]).toMatchObject({
      title: "New message",
      description: "You have 1 unread message.",
    });
    rerender({ count: 2 });
    expect(result.current.toasts[0]).toMatchObject({ description: "You have 2 unread messages." });
  });
});
