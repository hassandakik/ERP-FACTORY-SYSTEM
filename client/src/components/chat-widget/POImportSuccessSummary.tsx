// Extracted from ./POImportDraftCard.tsx
import { Check, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { POImportResult } from "./chatWidgetTypes";
import type { useLocation } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function POImportSuccessSummary({
  result,
  fmt,
  setLocation,
  downloadVerification,
}: {
  result: POImportResult;
  fmt: (n: number | string) => string;
  setLocation: ReturnType<typeof useLocation>[1];
  downloadVerification: (proformaId: number | string, reference: string) => Promise<void>;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 py-3">
      <div className="flex items-center gap-2 mb-2">
        <Check className="h-4 w-4 text-success-soft-foreground" />
        <span className="text-sm font-semibold text-success-soft-foreground">{t("chat.poImported")}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <span className="text-muted-foreground">{t("chat.poNumber")}</span>
        <span className="font-medium">{result.poNumber}</span>
        <span className="text-muted-foreground">{t("chat.container")}</span>
        <span className="font-medium">{result.containerNumber}</span>
        <span className="text-muted-foreground">{t("chat.items")}</span>
        <span className="font-medium">{result.lineCount}</span>
        <span className="text-muted-foreground">{t("chat.itemsTotal")}</span>
        <span className="font-medium">{fmt(result.itemsTotal)}</span>
        <span className="text-muted-foreground">{t("chat.grandTotal")}</span>
        <span className="font-semibold text-foreground">{fmt(result.grandTotal)}</span>
      </div>
      {result.crossCompany && (
        <p className="text-[11px] text-muted-foreground mt-2 italic">{t("chat.crossCompanyTransfer")}</p>
      )}
      <div className="flex gap-2 mt-3 flex-wrap">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          onClick={() => setLocation(`/containers`)}
          data-testid="button-view-po"
        >
          {t("chat.viewContainers")}
        </Button>
      </div>
      {result.availableProformas && result.availableProformas.length > 0 && (
        <div className="mt-3 border-t pt-3">
          <p className="text-[11px] font-semibold text-muted-foreground mb-1.5">{t("chat.downloadVerification")}</p>
          {result.availableProformas.length === 1 ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs w-full"
              data-testid="button-download-verification-excel"
              onClick={() =>
                void downloadVerification(result.availableProformas[0].id, result.availableProformas[0].reference)
              }
            >
              <Download className="h-3 w-3 me-1.5" />
              {result.availableProformas[0].reference}
            </Button>
          ) : (
            <div className="space-y-1">
              {result.availableProformas.map((p) => (
                <Button
                  key={p.id}
                  variant="outline"
                  size="sm"
                  className="w-full h-7 text-xs justify-start"
                  data-testid={`button-download-proforma-${p.id}`}
                  onClick={() => void downloadVerification(p.id, p.reference)}
                >
                  <Download className="h-3 w-3 me-1.5 shrink-0" />
                  {p.reference}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
