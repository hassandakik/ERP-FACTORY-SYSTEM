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

import Login from "@/pages/Login";

const ok = (body: unknown) => ({ ok: true, json: async () => body });
const refusal = (code: string, status = 401) => Object.assign(new Error(code), { code, status });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  harness.preferencesGet.mockResolvedValue({ value: null });
  harness.preferencesSet.mockResolvedValue(undefined);
  harness.preferencesRemove.mockResolvedValue(undefined);
});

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
