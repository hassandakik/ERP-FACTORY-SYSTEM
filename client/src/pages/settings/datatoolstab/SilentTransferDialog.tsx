import { Button } from "@/components/ui/button";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { refreshLists } from "@/lib/refreshGroups";
import { getErrorDetails } from "@shared/errorUtils";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { SilentTransferSetup } from "./SilentTransferSetup";
import { SilentTransferValidationIssues } from "./SilentTransferValidationIssues";
import { useOpenOnRequest } from "./useOpenOnRequest";
import type {
  DataToolsLocation,
  SilentTransferErrorLine,
  SilentTransferItem,
  SilentTransferStep,
  SilentTransferWarnItem,
} from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

export interface SilentTransferDialogProps {
  /** Bump to open the dialog at the setup step (chosen locations are kept). */
  openRequest: number;
  locations: DataToolsLocation[];
}

/** Silent stock transfer from an Excel file. Owns all of its own state. */
export function SilentTransferDialog({ openRequest, locations }: SilentTransferDialogProps) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { open: silentTransferOpen, setOpen: setSilentTransferOpen, opening } = useOpenOnRequest(openRequest);
  const [silentSrcId, setSilentSrcId] = useState("");
  const [silentDstId, setSilentDstId] = useState("");
  const [silentFile, setSilentFile] = useState<File | null>(null);
  const [silentValidItems, setSilentValidItems] = useState<SilentTransferItem[]>([]);
  const [silentWarnItems, setSilentWarnItems] = useState<SilentTransferWarnItem[]>([]);
  const [silentErrorLines, setSilentErrorLines] = useState<SilentTransferErrorLine[]>([]);
  const [silentIncludeWarnings, setSilentIncludeWarnings] = useState(false);
  const [silentParseError, setSilentParseError] = useState("");
  const [silentStep, setSilentStep] = useState<SilentTransferStep>("setup");
  const [isSilentParsing, setIsSilentParsing] = useState(false);
  const [isSilentApplying, setIsSilentApplying] = useState(false);
  const [silentAppliedCount, setSilentAppliedCount] = useState(0);

  if (opening) {
    setSilentStep("setup");
    setSilentValidItems([]);
    setSilentWarnItems([]);
    setSilentErrorLines([]);
    setSilentParseError("");
    setSilentFile(null);
    setSilentAppliedCount(0);
  }

  const applyItems = silentIncludeWarnings ? [...silentValidItems, ...silentWarnItems] : silentValidItems;
  const parseFile = async () => {
    if (!silentSrcId || !silentDstId || !silentFile) return;
    setIsSilentParsing(true);
    setSilentParseError("");
    try {
      const formData = new FormData();
      formData.append("file", silentFile);
      formData.append("sourceLocationId", silentSrcId);
      formData.append("destinationLocationId", silentDstId);
      const res = await fetch("/api/inventory/silent-transfer/parse", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setSilentValidItems(data.validItems || []);
      setSilentWarnItems(data.warnItems || []);
      setSilentErrorLines(data.errorLines || []);
      setSilentIncludeWarnings(false);
      setSilentStep("validation");
    } catch (error) {
      setSilentParseError(getErrorDetails(error).message);
    } finally {
      setIsSilentParsing(false);
    }
  };
  const applyTransfer = async () => {
    if (applyItems.length === 0) return;
    setIsSilentApplying(true);
    try {
      const res = await apiRequest("POST", "/api/inventory/silent-transfer/apply", {
        sourceLocationId: parseInt(silentSrcId),
        destinationLocationId: parseInt(silentDstId),
        items: applyItems,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      refreshLists([[API.inventory.byLocation.path], [API.locations.summary.path]]);
      setSilentAppliedCount(applyItems.length);
      setSilentStep("done");
    } catch (error) {
      setSilentParseError(getErrorDetails(error).message);
      setSilentStep("setup");
    } finally {
      setIsSilentApplying(false);
    }
  };
  const closeWhenDone = () => {
    setSilentTransferOpen(false);
    setSilentStep("setup");
    setSilentSrcId("");
    setSilentDstId("");
    setSilentFile(null);
    setSilentValidItems([]);
    setSilentWarnItems([]);
    setSilentErrorLines([]);
    setSilentParseError("");
    setSilentAppliedCount(0);
  };
  const form = useForm();
  const stepActions = {
    setup: {
      onSubmit: parseFile,
      submit: {
        disabled: !silentSrcId || !silentDstId || !silentFile,
        label: t("settings-data-tools.validateFile"),
        pendingLabel: t("settings-data-tools.validating"),
        testId: "button-silent-transfer-parse",
      },
      cancel: { label: t("settings-data-tools.cancel") },
    },
    validation: {
      onSubmit: applyTransfer,
      submit: {
        disabled: applyItems.length === 0,
        label:
          applyItems.length === 0
            ? t("settings-data-tools.noItemsToTransfer")
            : t("settings-data-tools.applyTransferItems", { count: applyItems.length }),
        pendingLabel: t("settings-data-tools.applying2"),
        testId: "button-silent-transfer-apply",
      },
      cancel: { hidden: true },
      extraActions: (
        <Button type="button" variant="outline" onClick={() => setSilentStep("setup")} disabled={isSilentApplying}>
          {t("settings-data-tools.back")}
        </Button>
      ),
    },
    done: {
      onSubmit: closeWhenDone,
      submit: { label: t("settings-data-tools.close"), testId: "button-silent-transfer-close" },
      cancel: { hidden: true },
    },
  }[silentStep];

  return (
    <FormDialog
      open={silentTransferOpen}
      onOpenChange={setSilentTransferOpen}
      form={form}
      confirmDiscard={false}
      pending={isSilentParsing || isSilentApplying}
      title={t("settings-data-tools.silentStockTransfer")}
      description={t("settings-data-tools.uploadAnExcelFile3")}
      contentClassName="max-w-3xl max-h-[85vh] overflow-y-auto"
      {...stepActions}
    >
      {silentStep === "setup" && (
        <SilentTransferSetup
          locations={locations}
          sourceId={silentSrcId}
          onSourceChange={setSilentSrcId}
          destinationId={silentDstId}
          onDestinationChange={setSilentDstId}
          file={silentFile}
          onFileChange={setSilentFile}
          parseError={silentParseError}
        />
      )}

      {silentStep === "validation" && (
        <SilentTransferValidationIssues
          silentValidItems={silentValidItems}
          silentWarnItems={silentWarnItems}
          silentErrorLines={silentErrorLines}
          silentIncludeWarnings={silentIncludeWarnings}
          setSilentIncludeWarnings={setSilentIncludeWarnings}
        />
      )}

      {silentStep === "done" && (
        <div className="flex flex-col items-center gap-4 py-6">
          <CheckCircle2 className="h-12 w-12 text-success-soft-foreground" />
          <div className="text-center">
            <p className="font-semibold text-lg">{t("settings-data-tools.transferComplete")}</p>
            <p className="text-sm text-muted-foreground">
              {tNode("settings-data-tools.itemsMovedSilentlyNo", {
                count: Number(silentAppliedCount),
                silentAppliedCount,
              })}
            </p>
          </div>
        </div>
      )}
    </FormDialog>
  );
}
