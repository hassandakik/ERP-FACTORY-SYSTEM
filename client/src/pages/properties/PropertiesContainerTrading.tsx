import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShieldCheck, Link2, Package } from "lucide-react";
import { usePropertiesContainerTradingState } from "./usePropertiesContainerTradingState";
import { PropertiesContainerTradingSection1, currency } from "./PropertiesContainerTradingSection1";

export default function PropertiesContainerTrading() {
  const {
    configure,
    copy,
    enabledPairs,
    externalSupplierId,
    file,
    importDate,
    importMutation,
    isLoading,
    preview,
    previewMutation,
    result,
    saveSelection,
    selectedPolicy,
    selections,
    setExternalSupplierId,
    setFile,
    setImportDate,
    setPreview,
    setResult,
    setTarget,
    setup,
    setupError,
    sourceId,
    target,
  } = usePropertiesContainerTradingState();

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10" data-testid="properties-container-trading">
      <PageHeader
        title="Container Trading"
        subtitle="Import Eurogulf and other supplier POs once in Properties, then create at-cost linked destination POs."
      />
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4" />
        <span>Each container belongs to one destination. No markup, cash payment or duplicate stock is created.</span>
      </div>
      {isLoading && <p>Loading authorized company relationships…</p>}
      {setupError && (
        <p role="alert" className="text-destructive">
          {(setupError as Error).message}
        </p>
      )}

      {setup && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-5 w-5" /> {copy.partnerSetup}
              </CardTitle>
              <CardDescription>{copy.partnerDescription}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ic-target">{copy.destinationCompany}</Label>
                  <select
                    id="ic-target"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="">{copy.chooseCompany}</option>
                    {setup.destinations.map((company) => (
                      <option value={company.id} key={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>{copy.setupLabel}</Label>
                  <p className="flex h-10 items-center rounded-md border px-3 text-sm" data-testid="ic-setup-status">
                    {!target ? copy.chooseDestinationStatus : selectedPolicy ? copy.ready : copy.notConfigured}
                  </p>
                </div>
              </div>
              <Button
                onClick={() => configure.mutate()}
                disabled={!target || configure.isPending}
                data-testid="button-ic-configure"
              >
                {configure.isPending ? copy.settingUp : selectedPolicy ? copy.verifySetup : copy.enableTrading}
              </Button>
              <p className="text-xs text-muted-foreground">{copy.payableExplanation}</p>
              <p className="text-xs text-muted-foreground" data-testid="ic-enabled-pairs">
                {copy.readyDestinations}{" "}
                {enabledPairs.length
                  ? enabledPairs
                      .map(
                        (policy) =>
                          setup.destinations.find((company) => company.id === policy.destinationCompanyId)?.name
                      )
                      .join(", ")
                  : copy.none}
              </p>
            </CardContent>
          </Card>

          <PropertiesContainerTradingSection1
            setFile={setFile}
            setPreview={setPreview}
            setResult={setResult}
            externalSupplierId={externalSupplierId}
            setExternalSupplierId={setExternalSupplierId}
            setup={setup}
            sourceId={sourceId}
            importDate={importDate}
            setImportDate={setImportDate}
            previewMutation={previewMutation}
            file={file}
            preview={preview}
            selections={selections}
            saveSelection={saveSelection}
            enabledPairs={enabledPairs}
            importMutation={importMutation}
          />

          {result && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" /> Linked purchase orders created
                </CardTitle>
                <CardDescription>
                  Batch {result.batchId} — {result.containerCount} containers; {currency(result.totalIntercompanyCost)}{" "}
                  at cost.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Container</TableHead>
                      <TableHead>Original supplier PO IDs</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Linked PO ID</TableHead>
                      <TableHead>Cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.containers.map((row) => (
                      <TableRow key={row.containerNumber}>
                        <TableCell>{row.containerNumber}</TableCell>
                        <TableCell>{row.sourcePoIds.join(", ")}</TableCell>
                        <TableCell>
                          {setup.destinations.find((c) => c.id === row.destinationCompanyId)?.name ??
                            row.destinationCompanyId}
                        </TableCell>
                        <TableCell>{row.destinationPoId}</TableCell>
                        <TableCell>{currency(row.landedTotal)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
