// Extracted from ./NotificationSettings.tsx
import { searchAny } from "@shared/searchNormalization";
import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { UserPlus } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { notificationSettingsCatalog } from "@/i18n/catalog/notification-settings";

export interface NotifRule {
  id: number;
  eventType: string;
  recipientUserId: string;
  isEnabled: boolean;
}

export interface UserItem {
  id: string;
  username: string;
}

export const GROUP_COLORS: Record<string, string> = {
  Loading: "text-brand-soft-foreground",
  Invoice: "text-warning-soft-foreground",
  Intercompany: "text-brand-soft-foreground",
  Accounting: "text-success-soft-foreground",
  Inventory: "text-warning-soft-foreground",
  Purchasing: "text-brand-soft-foreground",
  Production: "text-success-soft-foreground",
  Dispatch: "text-brand-soft-foreground",
  Attendance: "text-warning-soft-foreground",
  Payroll: "text-success-soft-foreground",
  Security: "text-destructive",
};

export function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

export function UserPicker({
  users,
  onAdd,
  disabled,
  eventId,
}: {
  users: UserItem[];
  onAdd: (userId: string) => void;
  disabled: boolean;
  eventId: string;
}) {
  const { t } = useModuleTranslation(notificationSettingsCatalog);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = users.filter((u) => searchAny(search, u.username));

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (u: UserItem) => {
    onAdd(u.id);
    setSearch("");
    setOpen(false);
  };

  if (users.length === 0) return null;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <SearchField
            ref={inputRef}
            value={search}
            onValueChange={(value) => {
              setSearch(value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(false);
                setSearch("");
              }
              if (e.key === "Enter" && filtered.length === 1) {
                handleSelect(filtered[0]);
              }
            }}
            aria-label={t("notification-settings.searchUserToAdd")}
            placeholder={t("notification-settings.searchUserToAdd")}
            className="h-8 text-sm"
            disabled={disabled}
            data-testid={`input-search-user-${eventId}`}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled || filtered.length === 0 || !search.trim()}
          onClick={() => {
            if (filtered.length === 1) handleSelect(filtered[0]);
          }}
          className="gap-1.5"
          data-testid={`button-add-user-${eventId}`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          {t("notification-settings.add")}
        </Button>
      </div>

      {open && filtered.length > 0 && search.trim() !== "" && (
        <UserSuggestions filtered={filtered} handleSelect={handleSelect} />
      )}
    </div>
  );
}

function UserSuggestions({ filtered, handleSelect }: { filtered: UserItem[]; handleSelect: (u: UserItem) => void }) {
  return (
    <div className="absolute start-0 end-0 top-full mt-1 z-50 rounded-md border bg-popover shadow-md overflow-hidden">
      {filtered.slice(0, 8).map((u) => (
        <UserSuggestion key={u.id} u={u} handleSelect={handleSelect} />
      ))}
    </div>
  );
}

function UserSuggestion({ u, handleSelect }: { u: UserItem; handleSelect: (user: UserItem) => void }) {
  return (
    <button
      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm hover-elevate text-start"
      onMouseDown={(e) => {
        e.preventDefault();
        handleSelect(u);
      }}
      data-testid={`option-user-${u.id}`}
    >
      <span className="flex items-center justify-center h-6 w-6 rounded-full bg-muted text-[11px] font-semibold shrink-0">
        {initials(u.username)}
      </span>
      <span>{u.username}</span>
    </button>
  );
}
