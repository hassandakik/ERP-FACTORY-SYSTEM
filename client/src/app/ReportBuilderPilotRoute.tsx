import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { AppLoadingState } from "./AppLoadingState";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";

const ReportBuilderPilotPage = lazy(() => import("@/pages/ReportBuilderPilotPage"));

/** Explicit pilot URL only, for Developer and Admin memberships; the server remains the authority and defaults off. */
export function isReportPilot(location: string, role: string | null | undefined): boolean {
  return location === "/report-builder" && isReportPilotRole(role);
}

/** Keyed by principal and company so no unsaved editor state survives a user or company switch. */
export function reportPilot(userId: string | number, companyId: number) {
  return (
    <Suspense fallback={<AppLoadingState />}>
      <ReportBuilderPilotPage key={String(userId) + ":" + companyId} actorId={String(userId)} />
    </Suspense>
  );
}
