import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { useFactoryReprintLabelsState } from "./useFactoryReprintLabelsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function ReprintLabelDesignDialog({
  designPickerOpen,
  setDesignPickerOpen,
  colors,
  openBrowserPrint,
  pendingLabels,
}: Pick<
  ReturnType<typeof useFactoryReprintLabelsState>,
  "colors" | "designPickerOpen" | "openBrowserPrint" | "pendingLabels" | "setDesignPickerOpen"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Dialog open={designPickerOpen} onOpenChange={setDesignPickerOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("factory-stock.chooseLabelDesign")}</DialogTitle>
          <DialogDescription>{t("factory-stock.pickTheBrandingFor")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 py-2">
          {colors.map((opt) => (
            <Button
              key={opt.value}
              variant="outline"
              onClick={() => {
                setDesignPickerOpen(false);
                openBrowserPrint(pendingLabels, opt.value);
              }}
              data-testid={`button-design-${opt.value}`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full me-2 shrink-0 border border-border/50"
                style={{ background: opt.color }}
              />
              {opt.label}
            </Button>
          ))}
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => {
              setDesignPickerOpen(false);
              openBrowserPrint(pendingLabels, NO_LABEL_BRANDING);
            }}
            data-testid="button-design-none"
          >
            {t("factory-stock.noBranding")}
          </Button>
          <Button variant="ghost" onClick={() => setDesignPickerOpen(false)} data-testid="button-design-cancel">
            {t("factory-stock.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
