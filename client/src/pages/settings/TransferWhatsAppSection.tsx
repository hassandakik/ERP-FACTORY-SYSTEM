import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Users,
  CheckCircle,
  XCircle,
  Loader2,
  MapPin,
  RefreshCw,
  Check,
  X,
} from "lucide-react";

import { CompanyRow } from "./CompanyRow";
import { useTransferWhatsAppState } from "./useTransferWhatsAppState";
import { renderTransferLocationRow } from "./renderTransferLocationRow";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

export function TransferWhatsAppSection() {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const sectionState = useTransferWhatsAppState();
  const {
    expanded,
    setExpanded,
    chatsLoading,
    chats,
    setChats,
    savingCompany,
    locDialogOpen,
    setLocDialogOpen,
    editingLoc,
    selectedChatId,
    setSelectedChatId,
    chatSearch,
    setChatSearch,
    settings,
    isLoading,
    locations,
    locLoading,
    loadChats,
    saveCompany,
    saveLocGroupMutation,
    openLocDialog,
    handleSaveLocGroup,
  } = sectionState;

  const filteredChats = chats.filter((c) => c.name.toLowerCase().includes(chatSearch.toLowerCase()));

  const locConfiguredCount = locations.filter((l) => l.transferWaGroupChatId).length;

  const renderLoader2 = () =>
    chatsLoading ? (
      <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("settings-whatsapp.loadingGroups")}
      </div>
    ) : (
      <>
        <button
          className={`w-full text-start px-3 py-2 text-sm hover-elevate flex items-center gap-2 ${!selectedChatId ? "bg-muted font-medium" : ""}`}
          onClick={() => setSelectedChatId("")}
          data-testid="option-loc-transfer-no-group"
        >
          <X className="h-3.5 w-3.5 text-muted-foreground" />
          {t("settings-whatsapp.useCompanyFallback")}
          {!selectedChatId && <Check className="h-4 w-4 ms-auto text-success-soft-foreground" />}
        </button>
        {filteredChats.length === 0 && (
          <p className="text-center text-muted-foreground text-sm py-4 px-3">
            {chats.length === 0
              ? t("settings-whatsapp.noWhatsappGroupsFound")
              : t("settings-whatsapp.noGroupsMatchYour")}
          </p>
        )}
        {filteredChats.map((chat) => (
          <button
            key={chat.id}
            className={`w-full text-start px-3 py-2 text-sm hover-elevate flex items-center gap-2 ${selectedChatId === chat.id ? "bg-muted font-medium" : ""}`}
            onClick={() => setSelectedChatId(chat.id)}
            data-testid={`option-loc-transfer-chat-${chat.id}`}
          >
            <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">{chat.name}</span>
            {selectedChatId === chat.id && <Check className="h-4 w-4 ms-auto shrink-0 text-success-soft-foreground" />}
          </button>
        ))}
      </>
    );
  const renderCheckCircle = () =>
    settings?.hasCredentials && settings?.waEnabled ? (
      <>
        <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.whatsappConnectedAndEnabled")}</span>
      </>
    ) : settings?.hasCredentials ? (
      <>
        <XCircle className="h-4 w-4 text-warning-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.credentialsSetButWhatsapp")}</span>
      </>
    ) : (
      <>
        <XCircle className="h-4 w-4 text-destructive-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.whatsappNotConfiguredSet")}</span>
      </>
    );
  return (
    <div className="rounded-md border">
      <button
        type="button"
        className="w-full flex items-center justify-between p-4 hover-elevate"
        onClick={() => setExpanded((v) => !v)}
        data-testid="button-toggle-transfer-wa"
      >
        <div className="flex items-center gap-3">
          <ArrowLeftRight className="h-4 w-4 text-blue-500" />
          <div className="text-start">
            <p className="text-sm font-medium">{t("settings-whatsapp.stockTransfersWhatsapp")}</p>
            <p className="text-xs text-muted-foreground">{t("settings-whatsapp.sendATransferImage")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {locConfiguredCount > 0 && (
            <Badge variant="secondary" className="text-xs">
              {tNode("settings-whatsapp.locationsConfigured", {
                count: Number(locConfiguredCount),
                locConfiguredCount,
              })}
            </Badge>
          )}
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
          )}
        </div>
      </button>
      {expanded && (
        <div className="border-t p-4 space-y-5">
          {isLoading ? (
            <LoadingState title={t("settings-whatsapp.loadingSettings")} />
          ) : (
            <>
              {/* Credential check */}
              <div className="flex items-center gap-2 text-sm">{renderCheckCircle()}</div>

              <Separator />

              {/* ── Per-location groups ── */}
              <div className="space-y-2">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> {t("settings-whatsapp.groupPerDestinationLocation")}
                </Label>
                <p className="text-xs text-muted-foreground">{t("settings-whatsapp.whenATransferArrives")}</p>
              </div>

              {locLoading ? (
                <LoadingState title={t("settings-whatsapp.loadingLocations")} />
              ) : locations.length === 0 ? (
                <EmptyState title={t("settings-whatsapp.noLocationsFound")} />
              ) : (
                <div className="space-y-2">
                  {locations.map((loc) => {
                    return renderTransferLocationRow({ chats, saveLocGroupMutation, openLocDialog }, loc);
                  })}
                </div>
              )}

              <Separator />

              {/* ── Company fallback groups ── */}
              <div className="space-y-2">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> {t("settings-whatsapp.companyFallbackGroup")}
                </Label>
                <p className="text-xs text-muted-foreground">{t("settings-whatsapp.usedForAnyDestination")}</p>
              </div>

              <div className="space-y-2">
                {(settings?.companies ?? []).map((company) => (
                  <CompanyRow
                    key={company.companyId}
                    company={company}
                    chats={chats}
                    chatsLoading={chatsLoading}
                    hasCredentials={settings?.hasCredentials ?? false}
                    onLoadChats={() => void loadChats()}
                    onSave={voidAsync(saveCompany)}
                    isSaving={savingCompany === company.companyId}
                  />
                ))}
              </div>

              <Separator />

              <div className="rounded-md bg-muted/40 p-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{t("settings-whatsapp.whatGetsSent")}</p>
                <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
                  <li>{t("settings-whatsapp.aPngImageCard")}</li>
                  <li>{t("settings-whatsapp.fromAndToLocation")}</li>
                  <li>{t("settings-whatsapp.tableOfAllItems")}</li>
                  <li>{t("settings-whatsapp.noCostsOrPricing")}</li>
                </ul>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Location group picker dialog ── */}
      <Dialog
        open={locDialogOpen}
        onOpenChange={(o) => {
          if (!o) setLocDialogOpen(false);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("settings-whatsapp.setTransferGroup")}</DialogTitle>
            <DialogDescription>
              {tNode("settings-whatsapp.chooseTheWhatsappGroup", { name: <strong>{editingLoc?.name}</strong> })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <SearchField
              placeholder={t("settings-whatsapp.searchGroups")}
              value={chatSearch}
              onValueChange={setChatSearch}
              wrapperClassName="flex-1"
              data-testid="input-loc-transfer-chat-search"
            />
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                setChats([]);
                void loadChats({ refresh: true });
              }}
              disabled={chatsLoading}
              data-testid="button-refresh-loc-transfer-chats"
              title={t("settings-whatsapp.refreshGroups2")}
            >
              <RefreshCw className={`h-4 w-4 ${chatsLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <div className="border rounded-md overflow-y-auto max-h-64">{renderLoader2()}</div>

          {selectedChatId && (
            <p className="text-xs text-muted-foreground">
              {tNode("settings-whatsapp.selected", {
                selectedChatId: <code className="font-mono">{selectedChatId}</code>,
              })}
            </p>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setLocDialogOpen(false)}
              data-testid="button-cancel-loc-transfer-wa"
            >
              {t("settings-whatsapp.cancel")}
            </Button>
            <Button
              onClick={handleSaveLocGroup}
              disabled={saveLocGroupMutation.isPending}
              data-testid="button-save-loc-transfer-wa"
            >
              {saveLocGroupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-1" /> : null}
              {t("settings-whatsapp.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
