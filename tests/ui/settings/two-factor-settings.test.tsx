/** My Settings -> Two-step sign-in, and the admin reset in Settings -> Users. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TwoFactorSettingsCard } from "@/pages/settings/TwoFactorSettingsCard";
import { ResetTwoFactorButton } from "@/pages/settings/users/ResetTwoFactorButton";
import { renderPage, respond } from "../pageHarness";

const STATUS = "/api/auth/2fa/status";
const off = {
  enrolled: false,
  enabledAt: null,
  recoveryCodesRemaining: 0,
  signInEnforced: true,
  requiredForAccount: true,
};
const on = { ...off, enrolled: true, enabledAt: "2026-12-20T08:00:00Z", recoveryCodesRemaining: 7 };
const CODES = ["aaaaa-11111", "bbbbb-22222"];
const fresh = respond(403, {
  message: "Confirm your password",
  code: "SESSION_PASSWORD_CONFIRMATION_REQUIRED",
});

describe("Two-step sign-in card", () => {
  it("asks for the password, sets up the app and shows the recovery codes once", async () => {
    let enrolled = false;
    let confirmed = false;
    const page = renderPage(<TwoFactorSettingsCard />, {
      api: (api) => {
        api.get(STATUS, () => (enrolled ? on : off));
        api.post("/api/auth/confirm-password", () => {
          confirmed = true;
          return { ok: true };
        });
        api.post("/api/auth/2fa/setup/start", () =>
          confirmed ? { secret: "ABCDEFGHABCDEFGH", otpauthUri: "otpauth://totp/x?secret=ABCDEFGHABCDEFGH" } : fresh
        );
        api.post("/api/auth/2fa/setup/confirm", ({ body }) => {
          if ((body as { code: string }).code !== "123456") {
            return respond(400, { message: "That code is not correct.", code: "TWO_FACTOR_CODE_INVALID" });
          }
          enrolled = true;
          return { recoveryCodes: CODES };
        });
      },
    });
    expect(await screen.findByText(/Your role must use two-step sign-in/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-two-factor-setup"));
    await page.user.type(await screen.findByTestId("input-confirm-password"), "secret-pass");
    await page.user.click(screen.getByTestId("button-submit-confirm-password"));

    expect(await screen.findByTestId("text-settings-secret")).toHaveTextContent("ABCD EFGH ABCD EFGH");
    await page.user.type(screen.getByTestId("input-two-factor-settings-code"), "000000");
    await page.user.click(screen.getByTestId("button-two-factor-settings-submit"));
    expect(await screen.findByTestId("text-two-factor-error")).toHaveTextContent(/not correct/);

    await page.user.clear(screen.getByTestId("input-two-factor-settings-code"));
    await page.user.type(screen.getByTestId("input-two-factor-settings-code"), "123 456");
    await page.user.click(screen.getByTestId("button-two-factor-settings-submit"));
    expect(await screen.findByTestId("list-settings-recovery-codes")).toHaveTextContent(CODES[1]);
    expect(page.sent("POST", "/api/auth/2fa/setup/confirm").at(-1)).toEqual({ code: "123456" });

    await page.user.click(screen.getByTestId("button-settings-codes-done"));
    await waitFor(() => expect(screen.getByTestId("badge-two-factor-status")).toHaveTextContent("Turned on"));
    expect(screen.getByTestId("text-two-factor-details")).toHaveTextContent("7 of 10 recovery codes left.");
    expect(screen.queryByTestId("list-settings-recovery-codes")).not.toBeInTheDocument();
  });

  it("turns off with a recovery code and makes new codes with an app code", async () => {
    let enrolled = true;
    const page = renderPage(<TwoFactorSettingsCard />, {
      api: (api) => {
        api.get(STATUS, () => (enrolled ? { ...on, signInEnforced: false } : { ...off, signInEnforced: false }));
        api.post("/api/auth/2fa/recovery-codes", { recoveryCodes: CODES });
        api.delete("/api/auth/2fa", () => {
          enrolled = false;
          return { removed: true };
        });
      },
    });
    expect(await screen.findByTestId("text-two-factor-not-enforced")).toBeInTheDocument();
    await page.user.click(await screen.findByTestId("button-two-factor-new-codes"));
    await page.user.type(screen.getByTestId("input-two-factor-settings-code"), "654321");
    await page.user.click(screen.getByTestId("button-two-factor-settings-submit"));
    expect(await screen.findByTestId("list-settings-recovery-codes")).toHaveTextContent(CODES[0]);
    expect(page.sent("POST", "/api/auth/2fa/recovery-codes")).toEqual([{ code: "654321" }]);
    await page.user.click(screen.getByTestId("button-settings-codes-done"));

    await page.user.click(await screen.findByTestId("button-two-factor-remove"));
    await page.user.type(screen.getByTestId("input-two-factor-settings-code"), "aaaaa-11111");
    await page.user.click(screen.getByTestId("button-two-factor-settings-submit"));
    await waitFor(() => expect(screen.getByTestId("badge-two-factor-status")).toHaveTextContent("Turned off"));
    expect(page.sent("DELETE", "/api/auth/2fa")).toEqual([{ recoveryCode: "aaaaa-11111" }]);
  });

  it("shows the lockout message", async () => {
    const page = renderPage(<TwoFactorSettingsCard />, {
      api: (api) => {
        api.get(STATUS, on);
        api.delete("/api/auth/2fa", respond(429, { message: "Too many", code: "TWO_FACTOR_LOCKED" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-two-factor-remove"));
    await page.user.type(screen.getByTestId("input-two-factor-settings-code"), "111111");
    await page.user.click(screen.getByTestId("button-two-factor-settings-submit"));
    expect(await screen.findByTestId("text-two-factor-error")).toHaveTextContent("Try again in 15 minutes.");
    expect(page.sent("DELETE", "/api/auth/2fa")).toEqual([{ code: "111111" }]);
  });
});

describe("Admin reset of two-step sign-in", () => {
  it("confirms, asks for the password and removes the user's authenticator", async () => {
    let confirmed = false;
    const page = renderPage(<ResetTwoFactorButton userId="u-7" username="omar" />, {
      api: (api) => {
        api.post("/api/auth/confirm-password", () => {
          confirmed = true;
          return { ok: true };
        });
        api.delete("/api/admin/users/u-7/two-factor", () => (confirmed ? { removed: true } : fresh));
      },
    });
    await page.user.click(screen.getByTestId("button-reset-two-factor"));
    expect(await screen.findByText("Reset two-step sign-in for omar?")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-reset-two-factor"));
    await page.user.type(await screen.findByTestId("input-confirm-password"), "secret-pass");
    await page.user.click(screen.getByTestId("button-submit-confirm-password"));
    expect(await screen.findByText("Two-step sign-in was reset.")).toBeInTheDocument();
    expect(page.sent("DELETE", "/api/admin/users/u-7/two-factor")).toHaveLength(2);
  });

  it("says when the user has no authenticator", async () => {
    const page = renderPage(<ResetTwoFactorButton userId="u-8" username="lina" />, {
      api: (api) =>
        api.delete(
          "/api/admin/users/u-8/two-factor",
          respond(409, { message: "none", code: "TWO_FACTOR_NOT_ENROLLED" })
        ),
    });
    await page.user.click(screen.getByTestId("button-reset-two-factor"));
    await page.user.click(await screen.findByTestId("button-confirm-reset-two-factor"));
    expect(await screen.findByText("This user has no authenticator app set up.")).toBeInTheDocument();
  });
});
