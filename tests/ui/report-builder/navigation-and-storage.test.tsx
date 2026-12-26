/**
 * Report Builder entry points: the navigation link appears only when the ERP
 * page access answer marks the Report Builder available, and a missing private
 * storage setup is explained instead of being reported as a general failure.
 */
import React from "react";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { ReportBuilderNavLink, useReportBuilderNavItems } from "@/components/sidebar/ReportBuilderNavLink";
import { panelFailureMessage, REPORT_STORAGE_UNAVAILABLE_MESSAGE } from "@/components/report-builder/reportPanelWork";
import { REPORT_STORAGE_UNAVAILABLE_CODE } from "@shared/reportBuilder/pilotRoles";
import { sessionKeys } from "@/lib/queryKeys";

function clientWith(reportBuilderAvailable?: true) {
  const queryFn = vi.fn(async () => ({ pageKeys: [], fullAccess: true, ...{ reportBuilderAvailable } }));
  const client = new QueryClient({ defaultOptions: { queries: { queryFn, retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { queryFn, wrapper };
}

describe("Report Builder navigation link", () => {
  it("shows the sidebar link when page access marks it available", async () => {
    const { queryFn, wrapper } = clientWith(true);
    render(<ReportBuilderNavLink role="Admin" companyId={7} />, { wrapper });
    const link = await screen.findByTestId("link-report-builder");
    expect(link.getAttribute("href")).toBe("/report-builder");
    expect(queryFn).toHaveBeenCalledWith(expect.objectContaining({ queryKey: sessionKeys.erpPages(7) }));
  });

  it("hides the sidebar link when page access does not mark it", async () => {
    const { queryFn, wrapper } = clientWith();
    render(<ReportBuilderNavLink role="Developer" companyId={7} />, { wrapper });
    await waitFor(() => expect(queryFn).toHaveBeenCalled());
    expect(screen.queryByTestId("link-report-builder")).toBeNull();
  });

  it("never shows it to roles that cannot use the Report Builder", () => {
    const { queryFn, wrapper } = clientWith(true);
    render(<ReportBuilderNavLink role="Manager" companyId={7} />, { wrapper });
    expect(queryFn).not.toHaveBeenCalled();
    expect(screen.queryByTestId("link-report-builder")).toBeNull();
  });

  it("gives the phone menu one Report Builder entry when available", async () => {
    const { wrapper } = clientWith(true);
    const { result } = renderHook(() => useReportBuilderNavItems("Admin", 7), { wrapper });
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0]).toMatchObject({ title: "Report Builder", url: "/report-builder" });
  });
});

describe("Report Builder storage notice", () => {
  it("explains missing private storage", () => {
    const error = Object.assign(Error("Workbook import failed"), { code: REPORT_STORAGE_UNAVAILABLE_CODE });
    expect(panelFailureMessage(error, "Request failed")).toBe(REPORT_STORAGE_UNAVAILABLE_MESSAGE);
  });

  it("keeps the panel's own message for any other failure", () => {
    expect(panelFailureMessage(Object.assign(Error("x"), { code: "NOT_READY" }), "Request failed")).toBe(
      "Request failed"
    );
    expect(panelFailureMessage(null, "Request failed")).toBe("Request failed");
  });
});
