// Extracted from ./NotificationsCenter.tsx to keep that module under the source-size cap.
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bell, CheckCheck, ExternalLink, Loader2 } from "lucide-react";
import { TABS, useNotificationsCenterState } from "./useNotificationsCenterState";
import { NotificationsCenterPopoverSectionContent } from "./NotificationsCenterPopoverSectionContent";
import { PushNotificationControl } from "./PushNotificationControl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

import { type UseMutationResult } from "@tanstack/react-query";

export function NotificationsCenterPopoverSection({
  activeTab,
  history,
  setHistory,
  notifError,
  retryNotifications,
  hasNextPage,
  hasPreviousPage,
  nextPage,
  previousPage,
  dismissAllICMutation,
  handleNotifClick,
  icCountData,
  icLoading,
  icRequests,
  markAllReadMutation,
  markReadMutation,
  navigate,
  notifList,
  notifLoading,
  open,
  selectedCompany,
  setActiveTab,
  setApproveReq,
  setConfirmBulkDismiss,
  setDismissNote,
  setDismissReq,
  setOpen,
  setSelectedAccountId,
  showNotifEmpty,
  totalBadge,
  unreadData,
  unreadInView,
}: Pick<
  ReturnType<typeof useNotificationsCenterState>,
  | "activeTab"
  | "history"
  | "setHistory"
  | "notifError"
  | "retryNotifications"
  | "hasNextPage"
  | "hasPreviousPage"
  | "nextPage"
  | "previousPage"
  | "dismissAllICMutation"
  | "handleNotifClick"
  | "icCountData"
  | "icLoading"
  | "icRequests"
  | "markAllReadMutation"
  | "markReadMutation"
  | "navigate"
  | "notifList"
  | "notifLoading"
  | "open"
  | "selectedCompany"
  | "setActiveTab"
  | "setApproveReq"
  | "setConfirmBulkDismiss"
  | "setDismissNote"
  | "setDismissReq"
  | "setOpen"
  | "setSelectedAccountId"
  | "showNotifEmpty"
  | "totalBadge"
  | "unreadData"
  | "unreadInView"
>) {
  const { t } = useModuleTranslation(panelsCatalog);
  const renderExternalLink = () => (
    <div className="flex items-center gap-1">
      {(unreadData?.count ?? unreadInView) > 0 && activeTab !== "intercompany" && (
        <MarkAllAsReadButton markAllReadMutation={markAllReadMutation} />
      )}
      {activeTab === "intercompany" && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7 px-2"
            disabled={icLoading || icRequests.length === 0 || dismissAllICMutation.isPending}
            onClick={() => setConfirmBulkDismiss(true)}
            data-testid="button-ic-dismiss-all"
          >
            {dismissAllICMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : t("panels.dismissAll2")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs gap-1 h-7 px-2"
            onClick={() => {
              setOpen(false);
              navigate("/intercompany-requests");
            }}
            data-testid="button-ic-view-all"
          >
            {t("panels.viewAll")}
            <ExternalLink className="h-3 w-3" />
          </Button>
        </>
      )}
    </div>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The button itself is the trigger: Radix puts type/aria-haspopup/aria-expanded on the
          trigger element, and on a wrapping <div> those are invalid ARIA (axe aria-allowed-attr). */}
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          title={t("panels.notifications")}
          aria-label={totalBadge > 0 ? t("panels.notificationsUnread", { totalBadge }) : t("panels.notifications")}
          data-testid="button-notifications-bell"
          className="relative"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {totalBadge > 0 && <UnreadBadge totalBadge={totalBadge} />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-2rem))] p-0"
        aria-label={t("panels.notifications")}
        data-testid="popover-notifications"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <p className="text-sm font-semibold">{t("panels.notifications")}</p>
            <p className="text-xs text-muted-foreground">
              {totalBadge > 0 ? t("panels.unread", { totalBadge }) : t("panels.allCaughtUp")}
            </p>
          </div>
          {renderExternalLink()}
        </div>

        <PushNotificationControl />

        {/* Tab bar */}
        <TabsList aria-label={t("panels.notifications")}>
          {TABS.map((tab) => (
            <PillTabButton
              key={tab.id}
              data-testid={`tab-notif-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              selected={activeTab === tab.id}
            >
              {tab.label}
              {tab.id === "intercompany" && (icCountData?.count ?? 0) > 0 && (
                <span className="ms-1 inline-flex h-3.5 min-w-3.5 px-0.5 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold">
                  {icCountData?.count}
                </span>
              )}
              {tab.id === "all" && (unreadData?.count ?? 0) > 0 && (
                <span className="ms-1 inline-flex h-3.5 min-w-3.5 px-0.5 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold">
                  {unreadData?.count}
                </span>
              )}
            </PillTabButton>
          ))}
        </TabsList>

        {activeTab !== "intercompany" && (
          <ToggleGroup fill className="mx-4 my-2 w-auto" aria-label={t("panels.notificationVisibility")}>
            <ToggleGroupItem
              pressed={!history}
              onClick={() => setHistory(false)}
              data-testid="button-notification-unread"
            >
              {t("panels.unread2")}
            </ToggleGroupItem>
            <ToggleGroupItem
              pressed={history}
              onClick={() => setHistory(true)}
              data-testid="button-notification-history"
            >
              {t("panels.history")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}

        {/* Body */}
        <NotificationsCenterPopoverSectionContent
          activeTab={activeTab}
          history={history}
          notifError={notifError}
          retryNotifications={retryNotifications}
          handleNotifClick={handleNotifClick}
          icLoading={icLoading}
          icRequests={icRequests}
          markReadMutation={markReadMutation}
          notifList={notifList}
          notifLoading={notifLoading}
          selectedCompany={selectedCompany}
          setApproveReq={setApproveReq}
          setDismissNote={setDismissNote}
          setDismissReq={setDismissReq}
          setSelectedAccountId={setSelectedAccountId}
          showNotifEmpty={showNotifEmpty}
        />
        {activeTab !== "intercompany" && (hasPreviousPage || hasNextPage) && (
          <div className="flex justify-between gap-2 border-t px-4 py-2">
            <Button size="sm" variant="outline" disabled={!hasPreviousPage || notifLoading} onClick={previousPage}>
              {t("panels.newer")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!hasNextPage || notifLoading || notifError}
              onClick={nextPage}
            >
              {t("panels.older")}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MarkAllAsReadButton({
  markAllReadMutation,
}: {
  markAllReadMutation: UseMutationResult<Response, Error, void, unknown>;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-xs gap-1 h-7"
      onClick={() => markAllReadMutation.mutate()}
      disabled={markAllReadMutation.isPending}
      data-testid="button-mark-all-read"
      title={t("panels.markAllAsRead")}
    >
      {markAllReadMutation.isPending ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <CheckCheck className="h-3 w-3" />
      )}
      <span className="hidden sm:inline">{t("panels.markAllRead")}</span>
    </Button>
  );
}

function UnreadBadge({ totalBadge }: { totalBadge: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -top-0.5 -end-0.5 h-4 min-w-4 px-0.5 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold flex items-center justify-center pointer-events-none"
      data-testid="badge-notif-count"
    >
      {totalBadge > 99 ? "99+" : totalBadge}
    </span>
  );
}
