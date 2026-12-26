import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { printingCatalog, printingText } from "@/i18n/catalog/printing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  HMD_AGENT_URL,
  agentStatus,
  getAgentPair,
  pairAgent,
  setAgentPrinters,
  submitAgentJob,
  unpairAgent,
  validateAgentPrinters,
  type AgentStatus,
} from "@/lib/hmdPrintAgentClient";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { generateA5LabelsHtml, generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { voidAsync } from "@/lib/voidAsync";
import type { PixelPrintFormat } from "@/lib/zebraPrint";

const LABEL_HTML = { A4: generateCombinedLabelsHtml, A5: generateA5LabelsHtml, sticker: generateStickerLabelsHtml };
const TEST_LABEL = {
  referenceNumber: "TEST-000001",
  articleCode: "TEST",
  productName: "PRINTER TEST — DO NOT USE",
  pieces: 1,
  approxWeightKg: "40",
  priorityColor: "#6A5ACD",
};

/** Prints one synthetic label on the saved printer. It never reads or writes stock. */
async function printTestLabel(format: PixelPrintFormat) {
  const pair = getAgentPair();
  const printer = format === "sticker" ? pair?.sticker : pair?.paper;
  if (!pair || !printer) throw new Error(printingText("printing.hmdAgentSaveFirst"));
  const scope = labelBannerCompanyScope();
  const assertCurrent = () => {
    if (scope.transitioning || labelBannerCompanyScope() !== scope)
      throw new Error(printingText("printing.hmdAgentCompanyChanged"));
  };
  await validateAgentPrinters(pair, [printer]);
  const { buildBaleLabelRasterPages } = await import("@/lib/baleLabelPdf");
  const html = LABEL_HTML[format]([TEST_LABEL], NO_LABEL_BRANDING);
  const pages = await buildBaleLabelRasterPages(html, format, assertCurrent);
  await submitAgentJob(pair, printer, format, pages, assertCurrent);
  toast({ title: printingText("printing.hmdAgentTestSent"), description: printingText("printing.hmdAgentTestCheck") });
}

type PrinterSelectProps = {
  label: string;
  value: string;
  names: string[];
  status: AgentStatus | null;
  disabled: boolean;
  onChange: (name: string) => void;
};

function PrinterSelect({ label, value, names, status, disabled, onChange }: PrinterSelectProps) {
  const { t } = useModuleTranslation(printingCatalog);
  const describe = (name: string) => {
    if (!status) return name;
    const printer = status.printers.find((candidate) => candidate.name === name);
    if (!printer) return t("printing.hmdAgentMissing", { name });
    return printer.status > 0 ? t("printing.hmdAgentDriverStatus", { name, status: String(printer.status) }) : name;
  };
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder={t("printing.selectPrinter")} />
        </SelectTrigger>
        <SelectContent>
          {names.map((name) => (
            <SelectItem key={name} value={name}>
              {describe(name)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function PairingForm({ busy, onPair }: { busy: boolean; onPair: (code: string) => void }) {
  const { t } = useModuleTranslation(printingCatalog);
  const [code, setCode] = useState("");
  return (
    <div className="space-y-2">
      <Label htmlFor="hmd-agent-code">{t("printing.hmdAgentPairingCode")}</Label>
      <Input
        id="hmd-agent-code"
        inputMode="numeric"
        maxLength={8}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        placeholder={t("printing.hmdAgentEightDigits")}
        autoComplete="off"
      />
      <Button disabled={busy || code.length !== 8} onClick={() => onPair(code)}>
        {t("printing.hmdAgentPair")}
      </Button>
    </div>
  );
}

type AssignmentProps = {
  paperFormat: "A4" | "A5";
  status: AgentStatus | null;
  busy: boolean;
  run: (action: () => Promise<void>) => void;
  refresh: () => Promise<void>;
};

/** Starts from the saved printers; the parent remounts it when those change. */
function PrinterAssignment({ paperFormat, status, busy, run, refresh }: AssignmentProps) {
  const { t } = useModuleTranslation(printingCatalog);
  const saved = getAgentPair();
  const [paper, setPaper] = useState(saved?.paper ?? "");
  const [sticker, setSticker] = useState(saved?.sticker ?? "");
  const complete = Boolean(paper && sticker && paper !== sticker);
  const unchanged = paper === saved?.paper && sticker === saved?.sticker;
  const installed = status?.printers.map((printer) => printer.name) ?? [];
  const names = [...new Set([...installed, paper, sticker])].filter(Boolean);
  const select = { names, status, disabled: busy };
  const save = async () => {
    await setAgentPrinters(paper, sticker);
    await refresh();
    toast({ title: t("printing.hmdAgentSaved") });
  };
  const cannotTest = busy || !complete || !unchanged;
  return (
    <>
      <PrinterSelect
        {...select}
        label={t("printing.hmdAgentPaperPrinter", { format: paperFormat })}
        value={paper}
        onChange={setPaper}
      />
      <PrinterSelect {...select} label={t("printing.hmdAgentStickerPrinter")} value={sticker} onChange={setSticker} />
      <Button disabled={busy || !complete} onClick={() => run(save)}>
        {t("printing.hmdAgentSave")}
      </Button>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={cannotTest} onClick={() => run(() => printTestLabel(paperFormat))}>
          {t("printing.hmdAgentTestPaper")}
        </Button>
        <Button variant="outline" disabled={cannotTest} onClick={() => run(() => printTestLabel("sticker"))}>
          {t("printing.hmdAgentTestSticker")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("printing.hmdAgentAdvice")}</p>
    </>
  );
}

/** Pairs this browser with the print agent on the same PC and assigns its two printers. */
export function HmdPrintAgentSettings({ paperFormat }: { paperFormat: "A4" | "A5" }) {
  const { t } = useModuleTranslation(printingCatalog);
  const [pair, setPair] = useState(getAgentPair);
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = voidAsync(async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      // A browser reports an unreachable or blocked agent as a TypeError without a useful message.
      const known = reason instanceof Error && !(reason instanceof TypeError);
      setError(known ? reason.message : t("printing.hmdAgentUnavailable"));
    } finally {
      setBusy(false);
    }
  });
  const refresh = async () => {
    setStatus(await agentStatus());
    setPair(getAgentPair());
  };
  const connect = async (code: string) => {
    await pairAgent(code);
    setPair(getAgentPair());
    await refresh();
  };
  const disconnect = async () => {
    await unpairAgent();
    setPair(null);
    setStatus(null);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("printing.hmdAgentIntro")}</p>
      <a href={`${HMD_AGENT_URL}/setup`} target="_blank" rel="noreferrer" className="text-sm underline">
        {t("printing.hmdAgentOpenSetup")}
      </a>
      {!pair && <PairingForm busy={busy} onPair={(code) => run(() => connect(code))} />}
      {pair && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={busy} onClick={() => run(refresh)}>
              {t("printing.hmdAgentRefresh")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => run(disconnect)}>
              {t("printing.hmdAgentDisconnect")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {status
              ? t("printing.hmdAgentConnected", { version: status.version, active: String(status.active) })
              : t("printing.hmdAgentPaired")}
          </p>
          <PrinterAssignment
            key={JSON.stringify([pair.paper, pair.sticker])}
            {...{ paperFormat, status, busy, run, refresh }}
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
