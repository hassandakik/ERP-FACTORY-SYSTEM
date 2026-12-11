import React from "react";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "./axe";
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

/**
 * Full-page axe scan of the login screen: the one page every user, on every
 * device, has to get through. Mocks mirror tests/ui/login-behavior.test.tsx.
 */
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  harness.preferencesGet.mockResolvedValue({ value: null });
  harness.preferencesSet.mockResolvedValue(undefined);
  harness.preferencesRemove.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("axe scan: login page", () => {
  it("has no WCAG A/AA violations in the light theme", async () => {
    renderWithProviders(<Login />);
    expect(screen.getByTestId("input-username")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("has no WCAG A/AA violations in the dark theme", async () => {
    document.documentElement.classList.add("dark");
    try {
      renderWithProviders(<Login />);
      expect(screen.getByTestId("input-password")).toBeInTheDocument();
      await expectNoAxeViolations(document.body);
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });

  it("names the credential fields for assistive technology", () => {
    renderWithProviders(<Login />);
    expect(screen.getByTestId("input-username")).toHaveAccessibleName();
    expect(screen.getByTestId("input-password")).toHaveAccessibleName();
    expect(screen.getByTestId("button-toggle-password")).toHaveAccessibleName();
    expect(screen.getByTestId("button-login")).toHaveAccessibleName();
  });
});
