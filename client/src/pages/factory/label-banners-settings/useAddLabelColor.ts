import { useRef, useState } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { uploadFactoryForm } from "@/lib/factory/uploadFactoryForm";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

/** The "add colour" form of the label settings: name, colour and an optional banner image. */
export function useAddLabelColor(onAdded: () => void) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { toast } = useToast();
  const addFileInputRef = useRef<HTMLInputElement | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addLabel, setAddLabel] = useState("");
  const [addColorHex, setAddColorHex] = useState("#3B82F6");
  const [addFile, setAddFile] = useState<File | null>(null);
  const [addingColor, setAddingColor] = useState(false);

  const handleAddSubmit = async () => {
    if (!addLabel.trim()) return toast({ title: t("factory-stock.pleaseEnterAColor"), variant: "destructive" });
    setAddingColor(true);
    try {
      const form = new FormData();
      form.append("label", addLabel.trim());
      form.append("colorHex", addColorHex);
      if (addFile) form.append("image", addFile);
      await uploadFactoryForm(erpEndpoints.labelDesignColors, form, t("factory-stock.failedToAddColor"));
      toast({ title: t("factory-stock.colorAdded") });
      setAddLabel("");
      setAddColorHex("#3B82F6");
      setAddFile(null);
      if (addFileInputRef.current) addFileInputRef.current.value = "";
      setAddOpen(false);
      onAdded();
    } catch (e) {
      toast({
        title: t("factory-stock.failedToAddColor"),
        description: getErrorDetails(e).message,
        variant: "destructive",
      });
    } finally {
      setAddingColor(false);
    }
  };
  return {
    addFileInputRef,
    addOpen,
    setAddOpen,
    addLabel,
    setAddLabel,
    addColorHex,
    setAddColorHex,
    addFile,
    setAddFile,
    addingColor,
    handleAddSubmit,
  };
}
