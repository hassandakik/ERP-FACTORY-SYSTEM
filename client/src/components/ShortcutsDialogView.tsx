// Extracted from ./KeyboardShortcuts.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export interface ShortcutDef {
  keys: string[];
  description: string;
}

export interface ShortcutGroup {
  label: string;
  shortcuts: ShortcutDef[];
}

function KeyBadge({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center justify-center min-w-7 h-6 px-1.5 rounded-sm border border-border bg-muted text-[0.7rem] font-mono font-semibold text-muted-foreground shadow-xs">
      {children}
    </span>
  );
}

function ShortcutRow({ s }: { s: ShortcutDef }) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-foreground">{s.description}</span>
      <span className="flex items-center gap-1 shrink-0">
        {s.keys.map((k, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && (
              <span className="text-[0.65rem] text-muted-foreground">
                {i === s.keys.length - 1 && s.keys.length > 2 ? t("shell.then") : "+"}
              </span>
            )}
            <KeyBadge>{k}</KeyBadge>
          </span>
        ))}
      </span>
    </div>
  );
}

export function ShortcutsDialogView({
  open,
  onClose,
  groups,
}: {
  open: boolean;
  onClose: () => void;
  groups: ShortcutGroup[];
}) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("shell.keyboardShortcutsLabel")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-5 mt-1">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                {group.label}
              </p>
              <div className="space-y-2">
                {group.shortcuts.map((s) => (
                  <ShortcutRow key={s.description} s={s} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          {t("shell.press")} <KeyBadge>?</KeyBadge> {t("shell.anyTimeOpenPanel")}
        </p>
      </DialogContent>
    </Dialog>
  );
}
