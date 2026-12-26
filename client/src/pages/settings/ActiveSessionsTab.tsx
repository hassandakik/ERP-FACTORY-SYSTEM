import { useSaveAction } from "@/hooks/use-save-action";
import { useQuery } from "@tanstack/react-query";
import { settingsApi } from "@/api/settingsApi";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { LogOut, ShieldAlert, RefreshCw } from "lucide-react";
import { SessionRow, type ActiveSession } from "./ActiveSessionRow";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";

function useSessionMutations() {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const revokeMutation = useSaveAction({
    mutationFn: async (sid: string) => {
      await settingsApi.deleteSession(sid);
    },
    invalidate: [["/api/sessions"]],
    success: t("settings-sessions.sessionRevoked"),
    errorTitle: t("settings-sessions.failedToRevokeSession"),
  });

  const revokeAllMutation = useSaveAction({
    mutationFn: async () => {
      await settingsApi.deleteAllSessions();
    },
    invalidate: [["/api/sessions"]],
    success: t("settings-sessions.allOtherSessionsSigned"),
    errorTitle: t("settings-sessions.failedToSignOut"),
  });
  return { revokeMutation, revokeAllMutation };
}

/** Sessions by user (username, else user id, else "unknown"), in first-seen order. */
function groupSessionsByUser(sessions: ActiveSession[]): Record<string, ActiveSession[]> {
  return sessions.reduce<Record<string, ActiveSession[]>>((acc, s) => {
    const key = s.username || s.userId || "unknown";
    if (!acc[key]) acc[key] = [];
    acc[key].push(s);
    return acc;
  }, {});
}

type SessionMutations = ReturnType<typeof useSessionMutations>;

function ActiveSessionsHeader({
  isAdmin,
  hasOtherSessions,
  refetch,
  revokeAllMutation,
}: {
  isAdmin: boolean;
  hasOtherSessions: boolean;
  refetch: () => unknown;
  revokeAllMutation: SessionMutations["revokeAllMutation"];
}) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  return (
    <div className="flex items-center justify-between flex-wrap gap-2">
      <div>
        <SectionHeading>
          <ShieldAlert className="h-6 w-6" />
          {t("settings-sessions.activeSessions")}
        </SectionHeading>
        <p className="text-muted-foreground mt-1">
          {isAdmin ? t("settings-sessions.viewAndRevokeSessions") : t("settings-sessions.manageWhereYouAre")}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="default" onClick={() => refetch()} data-testid="button-refresh-sessions">
          <RefreshCw className="h-4 w-4 me-2" />
          {t("settings-sessions.refresh")}
        </Button>
        {hasOtherSessions && !isAdmin && (
          <Button
            variant="destructive"
            size="default"
            onClick={() => revokeAllMutation.mutate()}
            disabled={revokeAllMutation.isPending}
            data-testid="button-signout-all"
          >
            <LogOut className="h-4 w-4 me-2" />
            {t("settings-sessions.signOutAllOther")}
          </Button>
        )}
      </div>
    </div>
  );
}

function SessionList({
  sessions,
  revokeMutation,
}: {
  sessions: ActiveSession[];
  revokeMutation: SessionMutations["revokeMutation"];
}) {
  return (
    <>
      {sessions.map((session) => (
        <SessionRow
          key={session.sid}
          session={session}
          onRevoke={() => revokeMutation.mutate(session.sid)}
          isRevoking={revokeMutation.isPending}
        />
      ))}
    </>
  );
}

function SessionsByUser({
  sessions,
  revokeMutation,
}: {
  sessions: ActiveSession[];
  revokeMutation: SessionMutations["revokeMutation"];
}) {
  return (
    <div className="space-y-6">
      {Object.entries(groupSessionsByUser(sessions)).map(([username, userSessions]) => (
        <div key={username}>
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-1">{username}</p>
          <div className="space-y-2">
            <SessionList sessions={userSessions} revokeMutation={revokeMutation} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ActiveSessionsTab({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);

  const {
    data: sessions = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ActiveSession[]>({
    queryKey: ["/api/sessions"],
  });

  const { revokeMutation, revokeAllMutation } = useSessionMutations();

  const otherSessions = sessions.filter((s) => !s.isCurrent);

  return (
    <div className="space-y-6">
      <ActiveSessionsHeader
        isAdmin={isAdmin}
        hasOtherSessions={otherSessions.length > 0}
        refetch={refetch}
        revokeAllMutation={revokeAllMutation}
      />

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : isError && sessions.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("settings-sessions.tryAgain")} className="py-8" />
      ) : sessions.length === 0 ? (
        <EmptyState title={t("settings-sessions.noActiveSessionsFound")} className="py-8" />
      ) : isAdmin ? (
        <SessionsByUser sessions={sessions} revokeMutation={revokeMutation} />
      ) : (
        <div className="space-y-2">
          <SessionList sessions={sessions} revokeMutation={revokeMutation} />
        </div>
      )}
    </div>
  );
}
