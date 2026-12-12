/**
 * The shell tells the user when the live-update WebSocket is down, keeps the
 * notice through the reconnect attempts and removes it once the server
 * confirms the link again. The notice is translated.
 */
import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { RealtimeStatusIndicator } from "@/components/RealtimeStatusIndicator";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { setRealtimeConnectionStatus } from "@/hooks/queryMatchesPendingInvalidation";
import { applicationArabicTranslations } from "@/i18n/applicationTranslations.ar";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { queryClient } from "@/lib/queryClient";
import { installFakeApi } from "./fakeApi";

const status = (value: "connecting" | "ready" | "disconnected") => act(() => setRealtimeConnectionStatus(value));

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.realtimeStatus;
});

describe("RealtimeStatusIndicator", () => {
  it("shows nothing while the first connection opens or once it is ready", () => {
    render(<RealtimeStatusIndicator graceMs={0} />);
    status("connecting");
    status("ready");
    expect(screen.queryByTestId("realtime-status-indicator")).toBeNull();
  });

  it("shows when the socket closes, through reconnecting, until the link is confirmed", async () => {
    render(<RealtimeStatusIndicator graceMs={0} />);
    status("ready");

    status("disconnected");
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent(applicationEnglishTranslations["realtime.disconnected"]);

    status("connecting");
    expect(screen.getByTestId("realtime-status-indicator")).toBeInTheDocument();

    status("ready");
    await waitFor(() => expect(screen.queryByTestId("realtime-status-indicator")).toBeNull());
  });

  it("does not flash for a reconnect shorter than the grace period", async () => {
    render(<RealtimeStatusIndicator graceMs={200} />);
    status("disconnected");
    status("connecting");
    status("ready");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByTestId("realtime-status-indicator")).toBeNull();
  });

  it("shows the notice in Arabic", async () => {
    const api = installFakeApi();
    api.get("/api/language-preference", { preferredLanguage: "ar" });
    localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "ar");
    render(
      <QueryClientProvider client={queryClient}>
        <ApplicationLanguageProvider>
          <RealtimeStatusIndicator graceMs={0} />
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
    status("disconnected");

    expect(await screen.findByText(applicationArabicTranslations["realtime.disconnected"])).toBeInTheDocument();
  });
});
