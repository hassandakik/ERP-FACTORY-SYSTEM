import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { evaluatePrinterQualification, QUALIFICATION_ORDER } from "@/lib/qzPrinterQualification";
import { voidAsync } from "@/lib/voidAsync";
import {
  usePrinterQualification,
  type PrinterQualificationModel,
  type QualificationProps,
} from "./usePrinterQualification";
import type { Trial } from "./useQualificationTrial";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { printingCatalog } from "@/i18n/catalog/printing";

const seconds = (ms: number) => (ms / 1000).toFixed(2);

export function QzPrinterQualification(props: QualificationProps) {
  const { t } = useModuleTranslation(printingCatalog);
  const model = usePrinterQualification(props);
  const { title, saved, session, initializing } = model;
  const sticker = props.format === "sticker";
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>
        {title}
        {saved ? ` ${t("printing.enabled")}` : ""}
      </Label>
      <p className="text-xs text-muted-foreground">
        {sticker ? t("printing.onlyUseWithZpl") : t("printing.vectorBarcodeWithThe")}
      </p>
      {!session && !initializing && <QualificationStart model={model} sticker={sticker} busy={props.busy} />}
      {initializing && <p className="text-sm">{t("printing.preparingTheComparison")}</p>}
      {session && <QualificationSession model={model} format={props.format} design={session.design} />}
    </div>
  );
}

function QualificationStart({
  model,
  sticker,
  busy,
}: {
  model: PrinterQualificationModel;
  sticker: boolean;
  busy: boolean;
}) {
  const { t, tNode } = useModuleTranslation(printingCatalog);
  const { saved, compatible, setCompatible, canCompare, start, disable } = model;
  const previous = saved && evaluatePrinterQualification(saved.samples);
  return (
    <>
      {previous && (
        <p className="text-sm">
          {tNode("printing.lastQualifiedStandardS", {
            seconds: seconds(previous.standardMs),
            seconds2: seconds(previous.acceleratedMs),
          })}
        </p>
      )}
      {sticker && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            disabled={busy}
            checked={compatible}
            onChange={(e) => setCompatible(e.target.checked)}
          />
          {t("printing.iConfirmedThisPrinter")}
        </label>
      )}
      <p className="text-xs text-muted-foreground">{t("printing.warmUpUsingThe")}</p>
      <Button size="sm" variant="outline" disabled={!canCompare} onClick={voidAsync(start)}>
        {saved ? t("printing.retestSpeedAndQuality") : t("printing.comparePrintSpeedAnd")}
      </Button>
      {saved && (
        <Button size="sm" variant="outline" disabled={busy} onClick={disable}>
          {t("printing.useStandardPdf")}
        </Button>
      )}
    </>
  );
}

function QualificationSession({
  model,
  format,
  design,
}: {
  model: PrinterQualificationModel;
  format: QualificationProps["format"];
  design: string;
}) {
  const { t, tNode } = useModuleTranslation(printingCatalog);
  const { samples, trial, error, sendTest, enable, release } = model;
  const comparison = evaluatePrinterQualification(samples);
  const inflight = trial && trial.acknowledgeMs === undefined && !error;
  return (
    <>
      <p className="text-sm">
        {tNode("printing.ofTestsVerified", {
          count: samples.length,
          count2: QUALIFICATION_ORDER.length,
          value:
            design === NO_LABEL_BRANDING ? t("printing.noLogoConfigured") : t("printing.usingCurrentCompanyArtwork"),
        })}
      </p>
      {samples.map((s) => (
        <p key={s.reference} className="text-xs">
          {tNode("printing.sPhysicalSQz", {
            value: s.variant === "standard" ? t("printing.standard") : t("printing.accelerated"),
            seconds: seconds(s.outputMs),
            seconds2: seconds(s.acknowledgeMs),
          })}
        </p>
      ))}
      {!trial && !comparison && !error && (
        <Button size="sm" onClick={voidAsync(sendTest)}>
          {tNode("printing.printTest", { QUALIFICATION_ORDER: QUALIFICATION_ORDER[samples.length] })}
        </Button>
      )}
      {trial && !error && <TrialSteps model={model} trial={trial} format={format} />}
      {comparison && (
        <div className="space-y-2">
          <p className="text-sm">
            {tNode("printing.averagePhysicalTimeStandard", {
              seconds: seconds(comparison.standardMs),
              seconds2: seconds(comparison.acceleratedMs),
            })}
          </p>
          <p className="text-xs">
            {comparison.faster ? t("printing.bothAcceleratedTrialsWere") : t("printing.noConsistentSpeedGain")}
          </p>
          {comparison.faster && (
            <Button size="sm" disabled={!!error} onClick={enable}>
              {t("printing.enableFasterPrinting")}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Button size="sm" variant="outline" disabled={!!inflight} onClick={release}>
        {t("printing.keepStandardPdfClose")}
      </Button>
    </>
  );
}

function TrialSteps({
  model,
  trial,
  format,
}: {
  model: PrinterQualificationModel;
  trial: Trial;
  format: QualificationProps["format"];
}) {
  const { t, tNode } = useModuleTranslation(printingCatalog);
  const { markOutput, scanned, setScanned, quality, setQuality, record } = model;
  const verified = trial.acknowledgeMs !== undefined && trial.outputMs !== undefined;
  return (
    <>
      <p className="text-xs">{tNode("printing.testPressTheButton", { reference: trial.reference })}</p>
      <Button size="sm" disabled={!trial.submitted || trial.outputMs !== undefined} onClick={markOutput}>
        {trial.outputMs === undefined ? t("printing.labelFinishedPrinting") : t("printing.physicalTimeRecorded")}
      </Button>
      {trial.acknowledgeMs === undefined && (
        <p className="text-xs text-muted-foreground">{t("printing.waitingForQzAcceptance")}</p>
      )}
      {verified && (
        <>
          <Label htmlFor={format + "-qualification-scan"}>{t("printing.scanThePrintedTest")}</Label>
          <Input
            id={format + "-qualification-scan"}
            autoComplete="off"
            value={scanned}
            onChange={(e) => setScanned(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={quality} onChange={(e) => setQuality(e.target.checked)} />
            {tNode("printing.correctSizeAndOrientation", {
              value: format === "sticker" ? ` ${t("printing.inMonochrome")}` : ` ${t("printing.andPriorityColorIs")}`,
            })}
          </label>
          <Button size="sm" disabled={!quality || scanned.trim() !== trial.reference} onClick={record}>
            {t("printing.verifyThisTest")}
          </Button>
        </>
      )}
    </>
  );
}
