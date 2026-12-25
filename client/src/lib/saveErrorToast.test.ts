import { describe, expect, it, vi } from "vitest";
import { isHandledGlobally, saveErrorToast } from "./saveErrorToast";

describe("saveErrorToast", () => {
  it("shows the title with the server's reason", () => {
    const toast = vi.fn();
    saveErrorToast(toast, { title: "Could not save the worker" })(new Error("The code is taken"));
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: "Could not save the worker",
      description: "The code is taken",
      variant: "destructive",
    });
  });

  it("does not replace a message the app already showed, such as a save waiting to be sent", () => {
    const toast = vi.fn();
    const queued = Object.assign(new Error("Offline"), { name: "OfflineQueued", _handledGlobally: true });
    saveErrorToast(toast, { title: "Could not save the worker" })(queued);
    expect(toast).not.toHaveBeenCalled();
    expect(isHandledGlobally(queued)).toBe(true);
  });

  it("treats other errors and missing ones as not shown yet", () => {
    for (const error of [new Error("No"), null, undefined, "text"]) expect(isHandledGlobally(error)).toBe(false);
  });
});
