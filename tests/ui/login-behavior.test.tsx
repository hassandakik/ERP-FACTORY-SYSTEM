import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "./helpers";

const harness = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  navigate: vi.fn(),
  toast: vi.fn(),
  preferencesGet: vi.fn(),
  preferencesSet: vi.fn(),
  preferencesRemove: vi.fn(),
  secureSet: vi.fn(),
  secureRemove: vi.fn(),
  setQueryData: vi.fn(),
  resetCsrfToken: vi.fn(),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/login", harness.navigate],
}));

vi.mock("@/lib/queryClient", () => ({
  apiRequest: harness.apiRequest,
  queryClient: { setQueryData: harness.setQueryData },
  resetCsrfToken: harness.resetCsrfToken,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: harness.toast }),
}));

vi.mock("@/components/ThemeToggle", () => ({
  ThemeToggle: () => <button type="button">theme</button>,
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false },
}));

vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: harness.preferencesGet,
    set: harness.preferencesSet,
    remove: harness.preferencesRemove,
  },
}));

vi.mock("@aparajita/capacitor-secure-storage", () => ({
  KeychainAccess: { whenUnlockedThisDeviceOnly: 1 },
  SecureStorage: {
    get: vi.fn(async () => null),
    set: harness.secureSet,
    remove: harness.secureRemove,
  },
}));

vi.mock("@aparajita/capacitor-biometric-auth", () => ({
  BiometryType: {
    faceId: "faceId",
    touchId: "touchId",
    faceAuthentication: "faceAuthentication",
    fingerprintAuthentication: "fingerprintAuthentication",
  },
  BiometricAuth: {
    authenticate: vi.fn(),
    checkBiometry: vi.fn(),
  },
}));

vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

import Login, { clearBiometricCredentials, saveBiometricCredentials } from "@/pages/Login";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  harness.preferencesGet.mockResolvedValue({ value: null });
  harness.preferencesSet.mockResolvedValue(undefined);
  harness.preferencesRemove.mockResolvedValue(undefined);
});

describe("login behavior", () => {
  it("fills the dynamic viewport and lets the page scroll at any zoom level", () => {
    renderWithProviders(<Login />);
    const page = screen.getByTestId("input-username").closest(".min-h-dvh") as HTMLElement;
    expect(page).toHaveClass("min-h-screen", "min-h-dvh", "flex-col");
    // Clipping overflow on wide screens hid the form at high browser zoom.
    for (const element of [page, ...Array.from(page.querySelectorAll<HTMLElement>("*"))]) {
      expect(element.className.toString()).not.toMatch(/\bxl:overflow-hidden\b/);
    }
    expect(screen.getByTestId("input-username")).toBeVisible();
  });

  it("renders credential controls and toggles password visibility", () => {
    renderWithProviders(<Login />);

    const username = screen.getByTestId("input-username") as HTMLInputElement;
    const password = screen.getByTestId("input-password") as HTMLInputElement;
    expect(username.value).toBe("");
    expect(password.type).toBe("password");

    fireEvent.change(username, { target: { value: "operator" } });
    fireEvent.change(password, { target: { value: "secret" } });
    expect(username.value).toBe("operator");
    expect(password.value).toBe("secret");

    fireEvent.click(screen.getByTestId("button-toggle-password"));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByTestId("button-toggle-password"));
    expect(password.type).toBe("password");
  });

  it("rejects an empty submission without sending a request", () => {
    renderWithProviders(<Login />);

    fireEvent.click(screen.getByTestId("button-login"));

    expect(harness.apiRequest).not.toHaveBeenCalled();
    expect(harness.toast).toHaveBeenCalledTimes(1);
  });

  it("clears the password and surfaces a failed password login", async () => {
    harness.apiRequest.mockRejectedValueOnce(new Error("invalid credentials"));
    renderWithProviders(<Login />);

    fireEvent.change(screen.getByTestId("input-username"), {
      target: { value: "operator" },
    });
    const password = screen.getByTestId("input-password") as HTMLInputElement;
    fireEvent.change(password, { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByTestId("button-login"));

    await waitFor(() => expect(harness.apiRequest).toHaveBeenCalledTimes(1));
    expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/auth/login", {
      username: "operator",
      password: "wrong-password",
    });
    await waitFor(() => expect(password.value).toBe(""));
    expect(harness.toast).toHaveBeenCalledTimes(1);
  });

  it("keeps biometric credentials in the device's secure store, never in plain preferences", async () => {
    await saveBiometricCredentials("operator", "secret");
    // Keychain access 1 is whenUnlockedThisDeviceOnly: readable only while unlocked, never migrated.
    expect(harness.secureSet).toHaveBeenCalledWith(
      "biometric_creds",
      { username: "operator", password: "secret" },
      false,
      false,
      1
    );
    expect(harness.preferencesSet).not.toHaveBeenCalledWith(expect.objectContaining({ key: "biometric_creds" }));
    // Any plain copy an older release left behind is deleted.
    expect(harness.preferencesRemove).toHaveBeenCalledWith({ key: "biometric_creds" });

    harness.preferencesRemove.mockClear();
    await clearBiometricCredentials();
    expect(harness.secureRemove).toHaveBeenCalledWith("biometric_creds", false);
    expect(harness.preferencesRemove).toHaveBeenCalledWith({ key: "biometric_creds" });
  });
});

const ok = (body: unknown) => ({ ok: true, json: async () => body });
const refusal = (code: string, status = 401) => Object.assign(new Error(code), { code, status });

function signIn() {
  renderWithProviders(<Login />);
  fireEvent.change(screen.getByTestId("input-username"), { target: { value: "owner" } });
  fireEvent.change(screen.getByTestId("input-password"), { target: { value: "correct-password" } });
  fireEvent.click(screen.getByTestId("button-login"));
}

describe("two-step verification at sign-in", () => {
  it("asks an enrolled user for the app code and finishes the sign-in", async () => {
    harness.apiRequest
      .mockResolvedValueOnce(ok({ twoFactorRequired: true, enrollmentRequired: false }))
      .mockResolvedValueOnce(ok({ id: "u1", username: "owner" }));
    signIn();

    const input = await screen.findByTestId("input-two-factor-code");
    expect(screen.getByTestId("dialog-two-factor")).toHaveTextContent("Two-step verification");
    expect(harness.resetCsrfToken).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "123 456" } });
    fireEvent.click(screen.getByTestId("button-two-factor-submit"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", "/api/auth/2fa/verify", { code: "123456" })
    );
    await waitFor(() => expect(screen.queryByTestId("dialog-two-factor")).not.toBeInTheDocument());
    expect(harness.resetCsrfToken).toHaveBeenCalled();
  });

  it("keeps the dialog open on a wrong code and can switch to a recovery code", async () => {
    harness.apiRequest
      .mockResolvedValueOnce(ok({ twoFactorRequired: true, enrollmentRequired: false }))
      .mockRejectedValueOnce(refusal("TWO_FACTOR_CODE_INVALID"))
      .mockResolvedValueOnce(ok({ id: "u1", username: "owner", recoveryCodesRemaining: 9 }));
    signIn();

    fireEvent.change(await screen.findByTestId("input-two-factor-code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByTestId("button-two-factor-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code is not correct");
    expect(screen.getByTestId("dialog-two-factor")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-two-factor-toggle-recovery"));
    fireEvent.change(screen.getByTestId("input-two-factor-code"), { target: { value: "abcd-efgh-jkmn" } });
    fireEvent.click(screen.getByTestId("button-two-factor-submit"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", "/api/auth/2fa/verify", {
        recoveryCode: "abcd-efgh-jkmn",
      })
    );
    await waitFor(() =>
      expect(harness.toast).toHaveBeenCalledWith(
        expect.objectContaining({ description: expect.stringContaining("Recovery code used") })
      )
    );
  });

  it("returns to the password form when the pending sign-in has expired", async () => {
    harness.apiRequest
      .mockResolvedValueOnce(ok({ twoFactorRequired: true, enrollmentRequired: false }))
      .mockRejectedValueOnce(refusal("TWO_FACTOR_SIGN_IN_EXPIRED"));
    signIn();

    fireEvent.change(await screen.findByTestId("input-two-factor-code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("button-two-factor-submit"));
    await waitFor(() => expect(screen.queryByTestId("dialog-two-factor")).not.toBeInTheDocument());
    expect(harness.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining("expired"), variant: "destructive" })
    );
    expect(screen.getByTestId("input-password")).toHaveValue("");
    expect(harness.resetCsrfToken).not.toHaveBeenCalled();
  });

  it("walks a new user through setting up the app and saving recovery codes", async () => {
    const recoveryCodes = Array.from({ length: 10 }, (_, index) => `AAAA-BBBB-CC${String(index).padStart(2, "0")}`);
    harness.apiRequest
      .mockResolvedValueOnce(ok({ twoFactorRequired: true, enrollmentRequired: true }))
      .mockResolvedValueOnce(
        ok({
          secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
          otpauthUri: "otpauth://totp/Dakzo%20ERP:owner?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
        })
      )
      .mockResolvedValueOnce(ok({ id: "u1", username: "owner", recoveryCodes }));
    signIn();

    expect(await screen.findByTestId("text-two-factor-secret")).toHaveTextContent(
      "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP"
    );
    expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/auth/2fa/enroll/start", {});
    expect(screen.getByTestId("link-two-factor-open-app")).toHaveAttribute(
      "href",
      expect.stringMatching(/^otpauth:\/\/totp\//)
    );
    await waitFor(() => expect(screen.getByTestId("img-two-factor-qr").getAttribute("src")).toMatch(/^data:image\//));

    fireEvent.change(screen.getByTestId("input-two-factor-code"), { target: { value: "654321" } });
    fireEvent.click(screen.getByTestId("button-two-factor-submit"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", "/api/auth/2fa/enroll/confirm", { code: "654321" })
    );

    const list = await screen.findByTestId("list-two-factor-recovery-codes");
    expect(list.querySelectorAll("li")).toHaveLength(10);
    expect(harness.resetCsrfToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("button-two-factor-continue"));
    await waitFor(() => expect(screen.queryByTestId("dialog-two-factor")).not.toBeInTheDocument());
    expect(harness.resetCsrfToken).toHaveBeenCalled();
  });
});
