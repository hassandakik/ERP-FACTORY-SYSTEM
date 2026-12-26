import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, Check, Loader2, MessageCircle, RefreshCw, Send } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { WhatsappGroupDialogProps } from "./useWhatsappGroupDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function WhatsappGroupDialog({
  open,
  onOpenChange,
  locationName,
  chats,
  search,
  setSearch,
  selectedId,
  setSelectedId,
  selectedName,
  enabled,
  setEnabled,
  onTest,
  onSave,
  testPending,
  savePending,
}: WhatsappGroupDialogProps) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const renderDialogFooter = () => (
    <DialogFooter className="sm:justify-between gap-2">
      <Button
        type="button"
        variant="outline"
        onClick={onTest}
        disabled={!selectedId || testPending || savePending}
        data-testid="button-test-location-wa-group"
      >
        {testPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Send className="me-2 h-4 w-4" />}
        {t("location-inventory.sendTest")}
      </Button>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={savePending || testPending}>
          {t("location-inventory.cancel")}
        </Button>
        <Button onClick={onSave} disabled={savePending || testPending} data-testid="button-confirm-wa-group">
          {savePending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {t("location-inventory.saveSettings")}
        </Button>
      </div>
    </DialogFooter>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            <span>{t("location-inventory.locationWhatsappStockReports")}</span>
          </DialogTitle>
          <DialogDescription>
            {tNode("location-inventory.linkTheWhatsappGroup", { locationName: <strong>{locationName}</strong> })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="wa-location-group-search">{t("location-inventory.whatsappGroup2")}</Label>
            <Input
              id="wa-location-group-search"
              placeholder={t("location-inventory.searchGroups")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-location-wa-group-search"
            />
            <p className="text-xs text-muted-foreground">{t("location-inventory.onlyGroupsFromThe")}</p>
          </div>

          <div className="max-h-60 overflow-y-auto border rounded-md p-1 space-y-1">
            {chats.loading || (chats.refreshing && !chats.connectionError) ? (
              <div className="p-4 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : chats.connectionError ? (
              <div className="p-4 text-center space-y-3" data-testid="location-wa-groups-error">
                <AlertTriangle className="h-5 w-5 text-warning-soft-foreground mx-auto" />
                <div>
                  <p className="text-sm font-medium">{t("location-inventory.whatsappGroupsCouldNot")}</p>
                  <p className="text-xs text-muted-foreground mt-1 wrap-break-word">{chats.connectionError}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={chats.retry}
                  disabled={chats.refreshing}
                  data-testid="button-retry-location-wa-groups"
                >
                  {chats.refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  {t("location-inventory.retryConnection")}
                </Button>
              </div>
            ) : chats.rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                {t("location-inventory.noWhatsappGroupsFound")}
              </div>
            ) : (
              chats.rows.map((chat) => (
                <button
                  type="button"
                  key={chat.id}
                  onClick={() => setSelectedId(chat.id)}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 px-3 py-2 rounded-md text-start transition-colors",
                    selectedId === chat.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                  )}
                  data-testid={`option-location-wa-group-${chat.id}`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{chat.name}</span>
                    <span
                      className={cn(
                        "block text-[11px] font-mono truncate",
                        selectedId === chat.id ? "text-primary-foreground/70" : "text-muted-foreground"
                      )}
                    >
                      {chat.id}
                    </span>
                  </span>
                  {selectedId === chat.id && <Check className="h-4 w-4 shrink-0" />}
                </button>
              ))
            )}
          </div>

          {selectedId ? (
            <div className="rounded-md border bg-muted/30 p-3 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{t("location-inventory.linkedDestination")}</p>
                  <p className="text-sm font-medium truncate">
                    {selectedName || t("location-inventory.selectedWhatsappGroup")}
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground break-all">{selectedId}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive shrink-0"
                  onClick={() => {
                    setSelectedId("");
                    setEnabled(false);
                  }}
                  data-testid="button-unlink-location-wa-group"
                >
                  {t("location-inventory.unlink")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {t("location-inventory.noWhatsappGroupIs")}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="location-wa-enabled">{t("location-inventory.enableStockReports")}</Label>
              <p className="text-xs text-muted-foreground">{t("location-inventory.allowsThisLinkedGroup")}</p>
            </div>
            <Switch
              id="location-wa-enabled"
              checked={Boolean(selectedId) && enabled}
              onCheckedChange={setEnabled}
              disabled={!selectedId}
              data-testid="switch-location-wa-enabled"
            />
          </div>
        </div>
        {renderDialogFooter()}
      </DialogContent>
    </Dialog>
  );
}
