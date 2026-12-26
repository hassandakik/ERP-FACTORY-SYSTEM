import { codeLabel } from "@/components/CodeLabel";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

/** Why a bale differs from its trip plan, in words. */
export function explainReason(reason: string): string {
  return (
    (
      {
        NOT_VERIFIED_ON_ANY_TRIP: factoryLoadingText("factory-loading.inMainLoadingNot"),
        EXPECTED_NOT_SCANNED: factoryLoadingText("factory-loading.assignedToThisTrip"),
        PLAN_BALE_NO_LONGER_LOADED: factoryLoadingText("factory-loading.assignedBaleWasRemoved"),
        NO_LONGER_IN_LOADING: factoryLoadingText("factory-loading.verifiedOnATruck"),
        ASSIGNED_TO_ANOTHER_TRIP: factoryLoadingText("factory-loading.verifiedHereAllocatedTo"),
        SCANNED_DIFFERENT_TRIP: factoryLoadingText("factory-loading.baleWasAssignedTo"),
        NOT_IN_TRIP_PLAN: factoryLoadingText("factory-loading.verifiedHereButNot"),
        NOT_IN_EXACT_TRIP_PLAN: factoryLoadingText("factory-loading.verifiedHereButNot2"),
        PLANNED_HERE_SCANNED_ELSEWHERE: factoryLoadingText("factory-loading.assignedToThisTrip2"),
        DUPLICATE_ACTIVE_VERIFICATION: factoryLoadingText("factory-loading.unexpectedDuplicateActiveVerif"),
      } as Record<string, string>
    )[reason] || codeLabel(reason)
  );
}
