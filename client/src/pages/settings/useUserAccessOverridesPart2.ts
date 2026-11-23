// Extracted from ./UserAccessOverrides.tsx
import { useQuery } from "@tanstack/react-query";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import type { useUserAccessOverridesPart1 } from "./useUserAccessOverridesPart1";
import { readJson } from "./useUserAccessOverridesPart1";

export type UserRule = { resource: AccessControlResource; action: AccessControlAction; decision: AccessDecision };

type UserResponse = {
  companyId: number;
  userId: string;
  role: string;
  policy: { revision: number; mode: string };
  rules: UserRule[];
  enforced: boolean;
};

type Preview = {
  companyId: number;
  role: string;
  resource: AccessControlResource;
  action: AccessControlAction;
  routeVerified: false;
  currentlyEnforcedByV2: false;
  roleDecision: AccessDecision;
  userDecision: AccessDecision;
  shadowUnverified: { allowed: boolean; reason: string };
  hypotheticalIfHandlerVerified: { allowed: boolean; reason: string };
  legacyModuleOnly: true;
};

export function useUserAccessOverridesPart2({
  companyId,
  userId,
  members,
  previewResource,
  previewAction,
}: Pick<
  ReturnType<typeof useUserAccessOverridesPart1>,
  "companyId" | "userId" | "members" | "previewResource" | "previewAction"
>) {
  const user = useQuery<UserResponse>({
    queryKey: ["/api/permissions-v2/users", companyId, userId, "overrides"],
    queryFn: () => readJson<UserResponse>(`/api/permissions-v2/users/${encodeURIComponent(userId)}/overrides`),
    enabled: !!companyId && !!userId && members.data?.companyId === companyId,
    retry: false,
  });
  const preview = useQuery<Preview>({
    queryKey: [
      "/api/permissions-v2/preview",
      companyId,
      userId,
      previewResource,
      previewAction,
      user.data?.policy?.revision,
    ],
    queryFn: () =>
      readJson<Preview>(
        `/api/permissions-v2/preview?userId=${encodeURIComponent(userId)}&resource=${encodeURIComponent(previewResource)}&action=${encodeURIComponent(previewAction)}`
      ),
    enabled: !!userId && !!companyId && user.data?.companyId === companyId && user.isSuccess,
    retry: false,
  });
  return { user, preview };
}
