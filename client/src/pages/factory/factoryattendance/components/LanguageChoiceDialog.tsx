import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

interface LanguageChoiceDialogProps {
  open: boolean;
  onClose: () => void;
  testId: string;
  /** Buttons are `${prefix}-english` and `${prefix}-arabic`. */
  buttonTestIdPrefix: string;
  isExport: boolean;
  onChoose: (lang: "en" | "ar") => void;
}

/** English/Arabic picker shown before an attendance print or Excel export. */
export function LanguageChoiceDialog({
  open,
  onClose,
  testId,
  buttonTestIdPrefix,
  isExport,
  onChoose,
}: LanguageChoiceDialogProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-w-xs" data-testid={testId}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Languages className="h-4 w-4" />
            {isExport ? t("factory-staff.chooseExportLanguage") : t("factory-staff.choosePrintLanguage")}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 pt-2">
          <Button onClick={() => onChoose("en")} data-testid={`${buttonTestIdPrefix}-english`}>
            {t("factory-staff.english")}
          </Button>
          <Button
            variant="outline"
            onClick={() => onChoose("ar")}
            data-testid={`${buttonTestIdPrefix}-arabic`}
            dir="rtl"
          >
            العربية
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
