import type { LabelData } from "@/lib/labelHtmlHelpers";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog3({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    designColors,
    designPickerOpen,
    setDesignPickerOpen,
    pendingReprintLabels,
    setPendingReprintLabels,
    openBrowserReprint,
  } = model;
  return (
    <Dialog
      open={designPickerOpen}
      onOpenChange={(open) => {
        if (!open) {
          setDesignPickerOpen(false);
          setPendingReprintLabels(null);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-stock.chooseLabelDesign")}</DialogTitle>
          <DialogDescription>{t("factory-stock.selectABrandColor")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          {designColors.map((opt) => (
            <button
              key={opt.value}
              data-testid={`button-design-${opt.value}`}
              className="flex flex-col items-center gap-2 p-3 rounded-md border hover-elevate cursor-pointer"
              onClick={() => {
                setDesignPickerOpen(false);
                if (pendingReprintLabels) {
                  const labels = pendingReprintLabels;
                  setPendingReprintLabels(null);
                  openBrowserReprint(labels, opt.value);
                }
              }}
            >
              {opt.previewUrl ? (
                <img src={opt.previewUrl} className="w-full h-16 rounded-md object-cover" alt={opt.label} />
              ) : (
                <span className="w-full h-16 rounded-md bg-muted flex items-center justify-center text-xs text-muted-foreground">
                  {t("factory-stock.noImageUploaded")}
                </span>
              )}
              <span className="text-sm font-medium">{opt.label}</span>
            </button>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <CancelButton setDesignPickerOpen={setDesignPickerOpen} setPendingReprintLabels={setPendingReprintLabels} />
          <Button
            variant="secondary"
            data-testid="button-design-none"
            onClick={() => {
              setDesignPickerOpen(false);
              if (pendingReprintLabels) {
                const labels = pendingReprintLabels;
                setPendingReprintLabels(null);
                openBrowserReprint(labels, NO_LABEL_BRANDING);
              }
            }}
          >
            {t("factory-stock.noBrandingBlank")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelButton({
  setDesignPickerOpen,
  setPendingReprintLabels,
}: {
  setDesignPickerOpen: Dispatch<SetStateAction<boolean>>;
  setPendingReprintLabels: Dispatch<SetStateAction<LabelData[] | null>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      variant="outline"
      onClick={() => {
        setDesignPickerOpen(false);
        setPendingReprintLabels(null);
      }}
    >
      {t("factory-stock.cancel")}
    </Button>
  );
}
