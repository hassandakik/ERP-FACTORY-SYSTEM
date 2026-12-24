import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { getAssignedPrinter, setAssignedPrinter, listPrinters, printLabelPdf, validateDualPrinters, type PixelPrintFormat } from "@/lib/zebraPrint";
import { clearQzCredential, importQzCredential, readQzCredential } from "@/lib/qzWorkstationCredentials";
import { generateA5LabelsHtml, generateCombinedLabelsHtml, generateStickerLabelsHtml } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { setHybridA4Printer, setNativeStickerPrinter } from "@/lib/baleLabelFastPrintSettings";
import { QzPrinterQualification } from "./QzPrinterQualification";
import { labelBannerCompanyScope } from "@/lib/labelBannerCompanyState";
import { voidAsync } from "@/lib/voidAsync";

/** Device-local setup; credentials are never sent to the ERP server. */
export function WorkstationPrinterSettings({ paperFormat }: { paperFormat: "A4" | "A5" }) {
  const [paper, setPaper] = useState(() => getAssignedPrinter("paper"));
  const [sticker, setSticker] = useState(() => getAssignedPrinter("sticker"));
  const [printers, setPrinters] = useState<string[]>([]);
  const [credential, setCredential] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void readQzCredential().then(value => setCredential(Boolean(value)), () => setCredential(false)); }, []);
  const doAction = async (action: () => Promise<void>) => {
    setBusy(true);
    try { await action(); }
    catch (error) { toast({ title: "Printer setup failed", description: error instanceof Error ? error.message : "Please retry.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const scan = () => doAction(async () => {
    const found = await listPrinters();
    setPrinters(found);
    if (!found.length) toast({ title: "No printers found", description: "Check Windows printer drivers and QZ Tray." });
  });
  const test = (format: PixelPrintFormat, printer: string) => doAction(async () => {
    const scope = labelBannerCompanyScope();
    const role = format === "sticker" ? "sticker" : "paper";
    const assertCurrent = () => {
      if (scope.transitioning || labelBannerCompanyScope() !== scope || getAssignedPrinter(role) !== printer)
        throw new Error("Company or printer changed.");
    };
    await validateDualPrinters([printer]);
    assertCurrent();
    const label = { referenceNumber: "TEST-000001", articleCode: "TEST", productName: "PRINTER TEST — DO NOT USE", pieces: 1, approxWeightKg: "40", priorityColor: "#6A5ACD" };
    const render = format === "sticker" ? generateStickerLabelsHtml : format === "A5" ? generateA5LabelsHtml : generateCombinedLabelsHtml;
    const { buildBaleLabelPdf } = await import("@/lib/baleLabelPdf");
    const pdf = await buildBaleLabelPdf(render([label], NO_LABEL_BRANDING), format, assertCurrent);
    await printLabelPdf(printer, format, pdf, assertCurrent);
    assertCurrent();
    toast({ title: "Test sent", description: "Check the physical output, size, text and test barcode." });
  });
  const options = [...new Set([...printers, paper, sticker].filter(Boolean))];
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Saved in this browser on this PC. Connect both printers in Windows and install <a className="underline" href="https://qz.io/download/" target="_blank" rel="noreferrer">QZ Tray</a>. If automatic printing fails, browser printing remains available.</p>
      <div className="space-y-2 rounded-md border p-3">
        <Label>Trusted signing credentials (once per PC)</Label>
        <p className="text-xs text-muted-foreground">{credential ? "Signing key saved on this PC. Test both printers to verify trust." : "Import a dedicated, administrator-provisioned QZ certificate and its PKCS#8 private key. Trust the certificate in QZ Tray for silent printing. Files stay in this browser."}</p>
        {!credential && <>
          <Label htmlFor="qz-cert">Certificate (.txt or .crt)</Label>
          <input id="qz-cert" className="block w-full text-xs" type="file" accept=".txt,.crt,.pem" onChange={event => setCertFile(event.target.files?.[0] ?? null)} />
          <Label htmlFor="qz-key">Private key (.pem)</Label>
          <input id="qz-key" className="block w-full text-xs" type="file" accept=".pem" onChange={event => setKeyFile(event.target.files?.[0] ?? null)} />
          <Button size="sm" disabled={busy || !certFile || !keyFile} onClick={voidAsync(() => doAction(async () => {
            if (!certFile || !keyFile) return;
            await importQzCredential(certFile, keyFile); setCredential(true); setCertFile(null); setKeyFile(null);
          }))}>Save signing credentials</Button>
        </>}
        {credential && <Button size="sm" variant="outline" disabled={busy} onClick={voidAsync(() => doAction(async () => {
          await clearQzCredential(); setNativeStickerPrinter(""); setHybridA4Printer(""); setCredential(false); setPrinters([]);
        }))}>Remove signing credentials</Button>}
      </div>
      <Button variant="outline" disabled={busy || !credential} className="w-full" onClick={voidAsync(scan)}>Refresh available printers</Button>
      <div className="space-y-2">
        <Label>{paperFormat} paper printer</Label>
        <Select value={paper} disabled={busy} onValueChange={name => { setPaper(name); setAssignedPrinter("paper", name); }}>
          <SelectTrigger aria-label="Paper printer" data-testid="select-paper-printer"><SelectValue placeholder="Select paper printer" /></SelectTrigger>
          <SelectContent>{options.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={busy || !paper || !credential} onClick={voidAsync(() => test(paperFormat, paper))}>Test paper printer</Button>
        {paperFormat === "A4" && <QzPrinterQualification key={JSON.stringify(["A4", paper, sticker, credential])}
          format="A4" printer={paper} other={sticker} credential={credential} busy={busy} setBusy={setBusy} />}

      </div>
      <div className="space-y-2">
        <Label>Sticker printer (3 × 1.97 inches)</Label>
        <Select value={sticker} disabled={busy} onValueChange={name => { setSticker(name); setAssignedPrinter("sticker", name); }}>
          <SelectTrigger aria-label="Sticker printer" data-testid="select-sticker-printer"><SelectValue placeholder="Select sticker printer" /></SelectTrigger>
          <SelectContent>{options.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={busy || !sticker || !credential} onClick={voidAsync(() => test("sticker", sticker))}>Test sticker printer</Button>
        <QzPrinterQualification key={JSON.stringify(["sticker", sticker, paper, credential])}
          format="sticker" printer={sticker} other={paper} credential={credential} busy={busy} setBusy={setBusy} />

      </div>
      {!paper || !sticker || paper === sticker || !credential ? <p className="text-xs text-destructive">Automatic paired printing requires two different assigned printers and trusted signing credentials.</p> : <p className="text-xs text-muted-foreground">Assignments saved. Verify both test prints at actual size before production use.</p>}
    </div>
  );
}
