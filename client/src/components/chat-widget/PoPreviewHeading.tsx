// Extracted from ./POImportDraftCard.tsx
import { ShoppingCart, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function PoPreviewHeading({ unresolvedCount, onDismiss }: { unresolvedCount: number; onDismiss: () => void }) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 py-2 bg-warning-soft flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <ShoppingCart className="h-4 w-4 text-warning-soft-foreground shrink-0" />
        <span className="text-sm font-semibold text-warning-soft-foreground">{t("chat.poImportPreview")}</span>
        {unresolvedCount > 0 && (
          <Badge variant="warning" className="text-[11px] px-1.5">
            {tNode("chat.unresolved", { unresolvedCount })}
          </Badge>
        )}
      </div>
      <Button
        aria-label={t("chat.dismiss")}
        variant="ghost"
        size="icon"
        className="h-5 w-5"
        onClick={onDismiss}
        data-testid="button-dismiss-po-import"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
