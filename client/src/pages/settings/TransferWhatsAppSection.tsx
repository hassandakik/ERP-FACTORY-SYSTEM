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

export function TransferWhatsAppSection() {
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
            <p className="text-sm font-medium">Stock Transfers — WhatsApp</p>
            <p className="text-xs text-muted-foreground">
              Send a transfer image to a specific group per destination location, or fall back to a company-wide group.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {locConfiguredCount > 0 && (
            <Badge variant="secondary" className="text-xs">
              {locConfiguredCount} location{locConfiguredCount !== 1 ? "s" : ""} configured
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
            <LoadingState title="Loading settings…" />
          ) : (
            <>
              {/* Credential check */}
              <div className="flex items-center gap-2 text-sm">
                {settings?.hasCredentials && settings?.waEnabled ? (
                  <>
                    <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
                    <span className="text-muted-foreground">WhatsApp connected and enabled.</span>
                  </>
                ) : settings?.hasCredentials ? (
                  <>
                    <XCircle className="h-4 w-4 text-warning-soft-foreground" />
                    <span className="text-muted-foreground">Credentials set but WhatsApp sending is disabled.</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 text-destructive-soft-foreground" />
                    <span className="text-muted-foreground">
                      WhatsApp not configured. Set credentials in WhatsApp &amp; Notifications → Main Instance.
                    </span>
                  </>
                )}
              </div>

              <Separator />

              {/* ── Per-location groups ── */}
              <div className="space-y-2">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> Group per Destination Location
                </Label>
                <p className="text-xs text-muted-foreground">
                  When a transfer arrives at a location, the image is sent to that location's group. If a location has
                  no group set, it falls back to the company-wide group below.
                </p>
              </div>

              {locLoading ? (
                <LoadingState title="Loading locations…" />
              ) : locations.length === 0 ? (
                <EmptyState title="No locations found." />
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
                  <Users className="h-3.5 w-3.5" /> Company Fallback Group
                </Label>
                <p className="text-xs text-muted-foreground">
                  Used for any destination location that doesn't have its own group set above.
                </p>
              </div>

              <div className="space-y-2">
                {(settings?.companies ?? []).map((company) => (
                  <CompanyRow
                    key={company.companyId}
                    company={company}
                    chats={chats}
                    chatsLoading={chatsLoading}
                    hasCredentials={settings?.hasCredentials ?? false}
                    onLoadChats={voidAsync(loadChats)}
                    onSave={voidAsync(saveCompany)}
                    isSaving={savingCompany === company.companyId}
                  />
                ))}
              </div>

              <Separator />

              <div className="rounded-md bg-muted/40 p-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">What gets sent:</p>
                <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
                  <li>A PNG image card with the transfer date</li>
                  <li>From and To location names</li>
                  <li>Table of all items with quantity and unit of measure</li>
                  <li>No costs or pricing — quantities only</li>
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
            <DialogTitle>Set Transfer Group</DialogTitle>
            <DialogDescription>
              Choose the WhatsApp group for transfers arriving at <strong>{editingLoc?.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <SearchField
              placeholder="Search groups…"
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
                void loadChats();
              }}
              disabled={chatsLoading}
              data-testid="button-refresh-loc-transfer-chats"
              title="Refresh groups"
            >
              <RefreshCw className={`h-4 w-4 ${chatsLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>

          <div className="border rounded-md overflow-y-auto max-h-64">
            {chatsLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading groups…
              </div>
            ) : (
              <>
                <button
                  className={`w-full text-start px-3 py-2 text-sm hover-elevate flex items-center gap-2 ${!selectedChatId ? "bg-muted font-medium" : ""}`}
                  onClick={() => setSelectedChatId("")}
                  data-testid="option-loc-transfer-no-group"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                  Use company fallback
                  {!selectedChatId && <Check className="h-4 w-4 ms-auto text-success-soft-foreground" />}
                </button>
                {filteredChats.length === 0 && (
                  <p className="text-center text-muted-foreground text-sm py-4 px-3">
                    {chats.length === 0
                      ? "No WhatsApp groups found. Make sure the API instance is connected."
                      : "No groups match your search."}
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
                    {selectedChatId === chat.id && (
                      <Check className="h-4 w-4 ms-auto shrink-0 text-success-soft-foreground" />
                    )}
                  </button>
                ))}
              </>
            )}
          </div>

          {selectedChatId && (
            <p className="text-xs text-muted-foreground">
              Selected: <code className="font-mono">{selectedChatId}</code>
            </p>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setLocDialogOpen(false)}
              data-testid="button-cancel-loc-transfer-wa"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveLocGroup}
              disabled={saveLocGroupMutation.isPending}
              data-testid="button-save-loc-transfer-wa"
            >
              {saveLocGroupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-1" /> : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
