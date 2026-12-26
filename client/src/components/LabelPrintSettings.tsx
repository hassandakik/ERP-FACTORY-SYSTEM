import type { Dispatch, SetStateAction } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Printer, TestTube } from "lucide-react";
import {
  getPrintMode,
  setPrintMode,
  getPrinterName,
  setPrinterName,
  listPrinters,
  printRawZpl,
  type PrintMode,
} from "@/lib/zebraPrint";
import { buildZplTestLabel } from "@/lib/zplBuilder";
import { voidAsync } from "@/lib/voidAsync";
import { HmdPrintAgentSettings } from "./HmdPrintAgentSettings";
import { PrintSettingsAccess } from "./PrintSettingsAccess";
import { WorkstationPrinterSettings } from "./WorkstationPrinterSettings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { printingCatalog } from "@/i18n/catalog/printing";

export type PaperFormat = "A4" | "A5";

const PAPER_FORMAT_KEY = "label_paper_format";

export function getPaperFormat(): PaperFormat {
  const val = localStorage.getItem(PAPER_FORMAT_KEY);
  if (val === "A5") return "A5";
  return "A4";
}

export function setPaperFormatSetting(format: PaperFormat) {
  localStorage.setItem(PAPER_FORMAT_KEY, format);
}

export function LabelPrintSettings() {
  return <PrintSettingsAccess>{(close) => <LabelPrintSettingsDialog close={close} />}</PrintSettingsAccess>;
}

function LabelPrintSettingsDialog({ close }: { close: () => void }) {
  const { t } = useModuleTranslation(printingCatalog);
  const [mode, setMode] = useState<PrintMode>(getPrintMode());
  const [printer, setPrinter] = useState(getPrinterName());
  const [paperFormat, setPaperFormat] = useState<PaperFormat>(getPaperFormat());
  const [printers, setPrinters] = useState<string[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [testPrinting, setTestPrinting] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    setMode(getPrintMode());
    setPrinter(getPrinterName());
    setPaperFormat(getPaperFormat());
  }, []);

  const handleModeChange = (newMode: string) => {
    const m = newMode as PrintMode;
    setMode(m);
    setPrintMode(m);
    if (m === "QZ_DUAL")
      void import("@/lib/baleLabelWarmup")
        .then(({ warmFactoryLabelPrinting }) => warmFactoryLabelPrinting())
        .catch(() => undefined);
  };

  const handlePrinterChange = (name: string) => {
    setPrinter(name);
    setPrinterName(name);
  };

  const handleRefreshPrinters = async () => {
    setLoadingPrinters(true);
    try {
      const list = await listPrinters();
      setPrinters(list);
      if (list.length === 0) {
        toast({
          title: t("printing.noPrintersFound"),
          description: t("printing.makeSureQzTray"),
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: t("printing.errorLoadingPrinters"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setLoadingPrinters(false);
    }
  };

  const handleTestPrint = async () => {
    setTestPrinting(true);
    try {
      const zpl = buildZplTestLabel();
      await printRawZpl(zpl);
      toast({ title: t("printing.testLabelSent"), description: t("printing.checkZebraPrinter") });
    } catch (err) {
      toast({
        title: t("printing.testPrintFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setTestPrinting(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("printing.labelPrintSettings")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>{t("printing.paperFormat")}</Label>
            <PaperFormatSelect paperFormat={paperFormat} setPaperFormat={setPaperFormat} />
            <p className="text-xs text-muted-foreground">
              {paperFormat === "A4" ? t("printing.eachA4SheetPrints") : t("printing.eachBalePrints2")}
            </p>
          </div>

          <div className="space-y-2">
            <Label>{t("printing.printMode")}</Label>
            <Select value={mode} onValueChange={handleModeChange}>
              <SelectTrigger aria-label={t("printing.printMode")} data-testid="select-print-mode">
                <SelectValue />
              </SelectTrigger>
              <PrintModeOptions />
            </Select>
            <LabelsPrintThroughNote mode={mode} />
          </div>

          <AssignedPrinterSettings mode={mode} paperFormat={paperFormat} />

          {mode === "ZEBRA_RAW" && (
            <>
              <div className="space-y-2">
                <Label>{t("printing.zebraPrinter")}</Label>
                <div className="flex gap-2">
                  <Select value={printer} onValueChange={handlePrinterChange}>
                    <SelectTrigger
                      aria-label={t("printing.zebraPrinter")}
                      data-testid="select-zebra-printer"
                      className="flex-1"
                    >
                      <SelectValue placeholder={t("printing.selectPrinter")} />
                    </SelectTrigger>
                    <SelectContent>
                      {printers.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    aria-label={t("printing.refresh")}
                    variant="outline"
                    size="icon"
                    onClick={voidAsync(handleRefreshPrinters)}
                    disabled={loadingPrinters}
                    data-testid="button-refresh-printers"
                  >
                    <Printer className="w-4 h-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t("printing.clickPrinterIconScan")}</p>
              </div>

              <div className="space-y-2">
                <Label>{t("printing.testPrint")}</Label>
                <Button
                  variant="outline"
                  onClick={voidAsync(handleTestPrint)}
                  disabled={testPrinting || !printer}
                  data-testid="button-test-zebra-print"
                  className="w-full"
                >
                  <TestTube className="w-4 h-4 me-1" />
                  {testPrinting ? t("printing.sending") : t("printing.printTestLabel")}
                </Button>
                <p className="text-xs text-muted-foreground">{t("printing.printsTestLabelMd30")}</p>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PrintModeOptions() {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <SelectContent>
      <SelectItem value="BROWSER">{t("printing.browserPrintDefault")}</SelectItem>
      <SelectItem value="HMD_AGENT">{t("printing.hmdAgentMode")}</SelectItem>
      <SelectItem value="QZ_DUAL">{t("printing.automaticDualPrinter")}</SelectItem>
      <SelectItem value="ZEBRA_RAW">{t("printing.zebraRawZplVia")}</SelectItem>
    </SelectContent>
  );
}

function AssignedPrinterSettings({ mode, paperFormat }: { mode: PrintMode; paperFormat: PaperFormat }) {
  if (mode === "HMD_AGENT") return <HmdPrintAgentSettings paperFormat={paperFormat} />;
  if (mode === "QZ_DUAL") return <WorkstationPrinterSettings paperFormat={paperFormat} />;
  return null;
}

function LabelsPrintThroughNote({ mode }: { mode: PrintMode }) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {mode === "BROWSER"
        ? t("printing.labelsPrintThrough")
        : mode === "QZ_DUAL" || mode === "HMD_AGENT"
          ? t("printing.sendPaperSticker")
          : t("printing.unbrandedNonPriority")}
    </p>
  );
}

function PaperFormatSelect({
  paperFormat,
  setPaperFormat,
}: {
  paperFormat: PaperFormat;
  setPaperFormat: Dispatch<SetStateAction<PaperFormat>>;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <Select
      value={paperFormat}
      onValueChange={(val) => {
        const f = val as PaperFormat;
        setPaperFormat(f);
        setPaperFormatSetting(f);
      }}
    >
      <SelectTrigger aria-label={t("printing.paperFormat")} data-testid="select-paper-format">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="A4">{t("printing.a41LabelPer")}</SelectItem>
        <SelectItem value="A5">{t("printing.a5A5Printers")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
