import { render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  decideBackAction,
  handleBackButton,
  installBackButtonHandler,
  type BackButtonEnvironment,
} from "@/lib/nativeBackButton";

function environment(pathname: string) {
  let listener: ((event: { canGoBack: boolean }) => void) | null = null;
  const env: BackButtonEnvironment = {
    app: {
      addListener: vi.fn(async (_event, callback) => {
        listener = callback;
        return { remove: () => undefined };
      }),
      exitApp: vi.fn(async () => undefined),
    },
    doc: document,
    history: { back: vi.fn() },
    location: { pathname },
  };
  return { env, press: (canGoBack: boolean) => listener?.({ canGoBack }) };
}

function OpenDialog() {
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogTitle>Edit voucher</DialogTitle>
        <DialogDescription>Unsaved lines</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Android Back button decision", () => {
  it("closes an overlay first, then goes back, and exits only at the root or without history", () => {
    expect(decideBackAction({ hasOpenOverlay: true, canGoBack: true, pathname: "/" })).toBe("close-overlay");
    expect(decideBackAction({ hasOpenOverlay: false, canGoBack: true, pathname: "/vouchers/12" })).toBe("history-back");
    expect(decideBackAction({ hasOpenOverlay: false, canGoBack: true, pathname: "/" })).toBe("exit");
    expect(decideBackAction({ hasOpenOverlay: false, canGoBack: true, pathname: "/login/" })).toBe("exit");
    expect(decideBackAction({ hasOpenOverlay: false, canGoBack: false, pathname: "/vouchers" })).toBe("exit");
  });
});

describe("Android Back button handler", () => {
  it("registers on the App plugin and navigates back from a deep screen", async () => {
    const { env, press } = environment("/factory/containers/7");
    await installBackButtonHandler(env);
    expect(env.app.addListener).toHaveBeenCalledWith("backButton", expect.any(Function));

    press(true);
    expect(env.history.back).toHaveBeenCalledOnce();
    expect(env.app.exitApp).not.toHaveBeenCalled();
  });

  it("closes an open dialog instead of navigating", async () => {
    render(<OpenDialog />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    const { env } = environment("/vouchers/12");

    expect(handleBackButton({ canGoBack: true }, env)).toBe("close-overlay");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(env.history.back).not.toHaveBeenCalled();
    expect(env.app.exitApp).not.toHaveBeenCalled();
  });

  it("exits the app at the root", async () => {
    const { env, press } = environment("/");
    await installBackButtonHandler(env);
    press(true);
    expect(env.app.exitApp).toHaveBeenCalledOnce();
    expect(env.history.back).not.toHaveBeenCalled();
  });
});
