import { type SetStateAction, type Dispatch, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  getAssignedPrinter,
  setAssignedPrinter,
  listPrinters,
  printLabelPdf,
  validateDualPrinters,
  type PixelPrintFormat,
} from "@/lib/zebraPrint";
import { clearQzCredential, importQzCredential, readQzCredential } from "@/lib/qzWorkstationCredentials";
import { generateA5LabelsHtml, generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { setHybridA4Printer, setNativeStickerPrinter } from "@/lib/baleLabelFastPrintSettings";
import { QzPrinterQualification } from "./QzPrinterQualification";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { printingCatalog } from "@/i18n/catalog/printing";
import { errorToast } from "@/lib/errorToast";

async function printTestLabel(format: PixelPrintFormat, printer: string) {
  const scope = labelBannerCompanyScope();
  const role = format === "sticker" ? "sticker" : "paper";
  const assertCurrent = () => {
    if (scope.transitioning || labelBannerCompanyScope() !== scope || getAssignedPrinter(role) !== printer)
      throw new Error("Company or printer changed.");
  };
  await validateDualPrinters([printer]);
  assertCurrent();
  const label = {
    referenceNumber: "TEST-000001",
    articleCode: "TEST",
    productName: "PRINTER TEST — DO NOT USE",
    pieces: 1,
    approxWeightKg: "40",
    priorityColor: "#6A5ACD",
  };
  const render =
    format === "sticker"
      ? generateStickerLabelsHtml
      : format === "A5"
        ? generateA5LabelsHtml
        : generateCombinedLabelsHtml;
  const { buildBaleLabelPdf } = await import("@/lib/baleLabelPdf");
  const pdf = await buildBaleLabelPdf(render([label], NO_LABEL_BRANDING), format, assertCurrent);
  await printLabelPdf(printer, format, pdf, assertCurrent);
  assertCurrent();
}

/** Runs one printer action at a time and reports its failure. */
function usePrinterAction() {
  const { t } = useModuleTranslation(printingCatalog);
  const [busy, setBusy] = useState(false);
  const doAction = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast(
        errorToast(t("printing.printerSetupFailed"), error instanceof Error ? error.message : t("printing.pleaseRetry"))
      );
    } finally {
      setBusy(false);
    }
  };
  return { busy, setBusy, doAction };
}

/** Device-local setup; credentials are never sent to the ERP server. */
export function WorkstationPrinterSettings({ paperFormat }: { paperFormat: "A4" | "A5" }) {
  const { t, tNode } = useModuleTranslation(printingCatalog);
  const [paper, setPaper] = useState(() => getAssignedPrinter("paper"));
  const [sticker, setSticker] = useState(() => getAssignedPrinter("sticker"));
  const [printers, setPrinters] = useState<string[]>([]);
  const [credential, setCredential] = useState(false);
  useEffect(() => {
    void readQzCredential().then(
      (value) => setCredential(Boolean(value)),
      () => setCredential(false)
    );
  }, []);
  const { busy, setBusy, doAction } = usePrinterAction();
  const scan = () =>
    doAction(async () => {
      const found = await listPrinters();
      setPrinters(found);
      if (!found.length)
        toast({ title: t("printing.noPrintersFound"), description: t("printing.checkWindowsPrinterDrivers") });
    });
  const test = (format: PixelPrintFormat, printer: string) =>
    doAction(async () => {
      await printTestLabel(format, printer);
      toast({ title: t("printing.testSent"), description: t("printing.checkThePhysicalOutput") });
    });
  const options = [...new Set([...printers, paper, sticker].filter(Boolean))];
  return (
    <div className="space-y-4">
      <QzTrayDownload />
      <SigningCredentials
        credential={credential}
        busy={busy}
        doAction={doAction}
        onSaved={() => setCredential(true)}
        onRemoved={() => {
          setCredential(false);
          setPrinters([]);
        }}
      />
      <Button variant="outline" disabled={busy || !credential} className="w-full" onClick={voidAsync(scan)}>
        {t("printing.refreshAvailablePrinters")}
      </Button>
      <div className="space-y-2">
        <Label>{tNode("printing.paperPrinter", { paperFormat })}</Label>
        <PaperPrinterSection paper={paper} options={options} busy={busy} setPaper={setPaper} />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !paper || !credential}
          onClick={voidAsync(() => test(paperFormat, paper))}
        >
          {t("printing.testPaperPrinter")}
        </Button>
        {paperFormat === "A4" && (
          <QzPrinterQualification
            key={JSON.stringify(["A4", paper, sticker, credential])}
            format="A4"
            printer={paper}
            other={sticker}
            credential={credential}
            busy={busy}
            setBusy={setBusy}
          />
        )}
      </div>
      <StickerPrinterSection
        sticker={sticker}
        options={options}
        busy={busy}
        setSticker={setSticker}
        credential={credential}
        test={test}
        paper={paper}
        setBusy={setBusy}
      />
      {!paper || !sticker || paper === sticker || !credential ? (
        <p className="text-xs text-destructive">{t("printing.automaticPairedPrintingRequire")}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{t("printing.assignmentsSavedVerifyBoth")}</p>
      )}
    </div>
  );
}

function PaperPrinterSection({
  paper,
  options,
  busy,
  setPaper,
}: {
  paper: string;
  options: string[];
  busy: boolean;
  setPaper: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <PrinterSelect
      role="paper"
      value={paper}
      options={options}
      disabled={busy}
      onSelect={setPaper}
      label={t("printing.paperPrinter2")}
      placeholder={t("printing.selectPaperPrinter")}
    />
  );
}

function QzTrayDownload() {
  const { tNode, t } = useModuleTranslation(printingCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("printing.savedInThisBrowser", {
        a: (
          <a className="underline" href="https://qz.io/download/" target="_blank" rel="noreferrer">
            {t("printing.qzTray")}
          </a>
        ),
      })}
    </p>
  );
}

function StickerPrinterSection({
  sticker,
  options,
  busy,
  setSticker,
  credential,
  test,
  paper,
  setBusy,
}: {
  sticker: string;
  options: string[];
  busy: boolean;
  setSticker: Dispatch<SetStateAction<string>>;
  credential: boolean;
  test: (format: PixelPrintFormat, printer: string) => Promise<void>;
  paper: string;
  setBusy: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <div className="space-y-2">
      <Label>{t("printing.stickerPrinter31")}</Label>
      <PrinterSelect
        role="sticker"
        value={sticker}
        options={options}
        disabled={busy}
        onSelect={setSticker}
        label={t("printing.stickerPrinter")}
        placeholder={t("printing.selectStickerPrinter")}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={busy || !sticker || !credential}
        onClick={voidAsync(() => test("sticker", sticker))}
      >
        {t("printing.testStickerPrinter")}
      </Button>
      <QzPrinterQualification
        key={JSON.stringify(["sticker", sticker, paper, credential])}
        format="sticker"
        printer={sticker}
        other={paper}
        credential={credential}
        busy={busy}
        setBusy={setBusy}
      />
    </div>
  );
}

function PrinterSelect({
  role,
  value,
  options,
  disabled,
  onSelect,
  label,
  placeholder,
}: {
  role: "paper" | "sticker";
  value: string;
  options: string[];
  disabled: boolean;
  onSelect: (name: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(name) => {
        onSelect(name);
        setAssignedPrinter(role, name);
      }}
    >
      <SelectTrigger aria-label={label} data-testid={`select-${role}-printer`}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((name) => (
          <SelectItem key={name} value={name}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SigningCredentials({
  credential,
  busy,
  doAction,
  onSaved,
  onRemoved,
}: {
  credential: boolean;
  busy: boolean;
  doAction: (action: () => Promise<void>) => Promise<void>;
  onSaved: () => void;
  onRemoved: () => void;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>{t("printing.trustedSigningCredentialsOnce")}</Label>
      <p className="text-xs text-muted-foreground">
        {credential ? t("printing.signingKeySavedOn") : t("printing.importADedicatedAdministrator")}
      </p>
      {!credential && (
        <>
          <Label htmlFor="qz-cert">{t("printing.certificateTxtOrCrt")}</Label>
          <input
            id="qz-cert"
            className="block w-full text-xs"
            type="file"
            accept=".txt,.crt,.pem"
            onChange={(event) => setCertFile(event.target.files?.[0] ?? null)}
          />
          <Label htmlFor="qz-key">{t("printing.privateKeyPem")}</Label>
          <input
            id="qz-key"
            className="block w-full text-xs"
            type="file"
            accept=".pem"
            onChange={(event) => setKeyFile(event.target.files?.[0] ?? null)}
          />
          <Button
            size="sm"
            disabled={busy || !certFile || !keyFile}
            onClick={voidAsync(() =>
              doAction(async () => {
                if (!certFile || !keyFile) return;
                await importQzCredential(certFile, keyFile);
                onSaved();
                setCertFile(null);
                setKeyFile(null);
              })
            )}
          >
            {t("printing.saveSigningCredentials")}
          </Button>
        </>
      )}
      {credential && <RemoveSigningCredentialsButton busy={busy} doAction={doAction} onRemoved={onRemoved} />}
    </div>
  );
}

function RemoveSigningCredentialsButton({
  busy,
  doAction,
  onRemoved,
}: {
  busy: boolean;
  doAction: (action: () => Promise<void>) => Promise<void>;
  onRemoved: () => void;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={voidAsync(() =>
        doAction(async () => {
          await clearQzCredential();
          setNativeStickerPrinter("");
          setHybridA4Printer("");
          onRemoved();
        })
      )}
    >
      {t("printing.removeSigningCredentials")}
    </Button>
  );
}
