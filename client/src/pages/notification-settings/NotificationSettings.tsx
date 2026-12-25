import { errorToast } from "@/lib/errorToast";
import type { ClientErrorLike } from "@/lib/clientError";
import { EVENT_TYPES } from "./NotificationSettingsEventCatalog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Separator } from "@/components/ui/separator";
import { Bell, Truck, FileText, ArrowLeftRight, X, Loader2, Shield } from "lucide-react";
import { GROUP_COLORS, initials, UserPicker, type NotifRule, type UserItem } from "./NotificationSettingsParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { notificationSettingsCatalog } from "@/i18n/catalog/notification-settings";

// ── Types ──────────────────────────────────────────────────────────────────────

// ── Constants ──────────────────────────────────────────────────────────────────

const GROUP_ICONS: Record<string, typeof Truck> = {
  Loading: Truck,
  Invoice: FileText,
  Intercompany: ArrowLeftRight,
  Security: Shield,
};

// ── User initials helper ───────────────────────────────────────────────────────

// ── Searchable user picker ─────────────────────────────────────────────────────

// ── Main Component ─────────────────────────────────────────────────────────────

export default function NotificationSettings() {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;

  const {
    data: rules = [],
    isLoading: rulesLoading,
    error: rulesError,
    refetch: refetchRules,
  } = useQuery<NotifRule[]>({
    queryKey: ["/api/notification-rules", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const r = await fetch("/api/notification-rules", { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load rules");
      return r.json();
    },
  });

  const {
    data: allUsers = [],
    isLoading: usersLoading,
    error: usersError,
    refetch: refetchUsers,
  } = useQuery<UserItem[]>({
    queryKey: ["/api/notification-users", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const r = await fetch("/api/notification-users", { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load users");
      return r.json();
    },
  });

  const ruleMap: Record<string, string[]> = {};
  for (const rule of rules) {
    if (!ruleMap[rule.eventType]) ruleMap[rule.eventType] = [];
    ruleMap[rule.eventType].push(rule.recipientUserId);
  }

  const saveMutation = useMutation({
    mutationFn: ({ eventType, recipientUserIds }: { eventType: string; recipientUserIds: string[] }) =>
      apiRequest("PUT", "/api/notification-rules", { eventType, recipientUserIds }),
    // Each save replaces an event's whole list, so the next one must wait for the list just saved.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/notification-rules", companyId] }),
    onError: (err: ClientErrorLike) => toast(errorToast(t("notification-settings.saveFailed"), err.message)),
  });

  const addRecipient = (eventType: string, userId: string) => {
    const current = ruleMap[eventType] ?? [];
    if (current.includes(userId)) return;
    saveMutation.mutate({ eventType, recipientUserIds: [...current, userId] });
  };

  const removeRecipient = (eventType: string, userId: string) => {
    const current = ruleMap[eventType] ?? [];
    saveMutation.mutate({ eventType, recipientUserIds: current.filter((id) => id !== userId) });
  };

  const getUserName = (uid: string) => allUsers.find((u) => u.id === uid)?.username ?? uid;

  const groups = Array.from(new Set(EVENT_TYPES.map((e) => e.group)));

  if (rulesLoading || usersLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Without the saved lists, adding one person would remove everyone else.
  const loadError = rulesError ?? usersError;
  if (loadError) {
    return (
      <ErrorState
        description={loadError.message}
        action={<RetryRulesButton refetchRules={refetchRules} refetchUsers={refetchUsers} />}
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 sm:space-y-8 sm:px-4 sm:py-8">
      {/* Header */}
      <NotificationSettingsHeader />

      <Separator />

      {/* Groups */}
      {groups.map((group) => {
        const GroupIcon = GROUP_ICONS[group] ?? Bell;
        const groupColor = GROUP_COLORS[group] ?? "text-muted-foreground";
        const groupEvents = EVENT_TYPES.filter((e) => e.group === group);

        return (
          <section key={group} className="space-y-3">
            {/* Group label */}
            <div className="flex items-center gap-2">
              <GroupIcon className={`h-3.5 w-3.5 ${groupColor}`} />
              <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{group}</span>
            </div>

            <div className="space-y-2">
              {groupEvents.map((event) => {
                const EventIcon = event.icon;
                const recipients = ruleMap[event.id] ?? [];
                const unselected = allUsers.filter((u) => !recipients.includes(u.id));
                const isSaving = saveMutation.isPending;

                return (
                  <div key={event.id} className="rounded-lg border bg-card" data-testid={`card-event-${event.id}`}>
                    {/* Event header */}
                    <EventHeader event={event} EventIcon={EventIcon} recipients={recipients} />

                    {/* Recipients row */}
                    <div className="px-4 pb-3 space-y-3">
                      {recipients.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {recipients.map((uid) => (
                            <RecipientBadge
                              key={uid}
                              eventId={event.id}
                              uid={uid}
                              name={getUserName(uid)}
                              disabled={isSaving}
                              onRemove={() => removeRecipient(event.id, uid)}
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">
                          {t("notification-settings.noRecipientsNobody")}
                        </p>
                      )}

                      {/* Searchable add */}
                      {unselected.length > 0 && (
                        <UserPicker
                          users={unselected}
                          onAdd={(uid) => addRecipient(event.id, uid)}
                          disabled={isSaving}
                          eventId={event.id}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function EventHeader({
  event,
  EventIcon,
  recipients,
}: {
  event: (typeof EVENT_TYPES)[number];
  EventIcon: (typeof EVENT_TYPES)[number]["icon"];
  recipients: string[];
}) {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  return (
    <div className="flex items-start gap-3 px-4 pt-4 pb-3">
      <div className={`flex items-center justify-center h-7 w-7 rounded-md ${event.bg} shrink-0 mt-0.5`}>
        <EventIcon className={`h-3.5 w-3.5 ${event.color}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight">{event.label}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{event.description}</p>
      </div>
      <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full shrink-0">
        {recipients.length}{" "}
        {recipients.length === 1 ? t("notification-settings.user") : t("notification-settings.users")}
      </span>
    </div>
  );
}

function NotificationSettingsHeader() {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  return (
    <PageHeader
      title={t("notification-settings.notificationSettings")}
      subtitle="Configure which users receive notifications for each system event."
      icon={<Bell className="h-5 w-5 text-primary" />}
      meta={
        <span className="flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5" />
          {t("notification-settings.adminDeveloperOnly")}
        </span>
      }
    />
  );
}

function RetryRulesButton({
  refetchRules,
  refetchUsers,
}: {
  refetchRules: () => unknown;
  refetchUsers: () => unknown;
}) {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  return (
    <Button
      onClick={() => {
        void refetchRules();
        void refetchUsers();
      }}
    >
      {t("notification-settings.tryAgain")}
    </Button>
  );
}

function RecipientBadge({
  eventId,
  uid,
  name,
  disabled,
  onRemove,
}: {
  eventId: string;
  uid: string;
  name: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  return (
    <span
      className="inline-flex items-center gap-1.5 h-7 ps-2 pe-1.5 rounded-full border bg-muted/60 text-xs font-medium"
      data-testid={`badge-recipient-${eventId}-${uid}`}
    >
      <span className="flex items-center justify-center h-4 w-4 rounded-full bg-primary/20 text-[11px] font-bold text-primary">
        {initials(name)}
      </span>
      {name}
      <button
        onClick={onRemove}
        disabled={disabled}
        className="flex items-center justify-center h-4 w-4 rounded-full hover:bg-destructive/20 hover:text-destructive transition-colors opacity-60 hover:opacity-100"
        data-testid={`button-remove-${eventId}-${uid}`}
        title={t("notification-settings.remove")}
        aria-label={t("notification-settings.removeLabel", { getUserName: name })}
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </span>
  );
}
