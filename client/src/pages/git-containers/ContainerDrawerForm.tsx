import { formatTrackingDay } from "@/lib/format/dates";
import { LabelledInput, LabelledNumericInput, LabelledTextarea } from "@/components/ui/labelled-input";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { DrawerForm, EnrichedContainerRow } from "./gitContainerTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

interface ContainerDrawerFormProps {
  form: DrawerForm;
  set: <K extends keyof DrawerForm>(field: K, val: DrawerForm[K]) => void;
  container: EnrichedContainerRow;
  canEdit: boolean;
  maxOffload: string | null;
  daysDelayed: number | null;
}

export function ContainerDrawerForm({
  form,
  set,
  container,
  canEdit,
  maxOffload,
  daysDelayed,
}: ContainerDrawerFormProps) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const transUpper = form.transporter.toUpperCase();
  const transLabel =
    transUpper.includes("FARHAT") || transUpper.includes("CONTINENTAL")
      ? "(+11d)"
      : transUpper.includes("KDOUH")
        ? "(+12d)"
        : form.transporter
          ? "(+14d)"
          : "";

  const renderMaxOffload = () => (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <p className="text-xs text-muted-foreground">{t("git-containers.maxOffloadDate")}</p>
        <p
          className={cn(
            "text-sm font-medium",
            maxOffload && new Date(maxOffload) < new Date() ? "text-destructive-soft-foreground" : ""
          )}
        >
          {formatTrackingDay(maxOffload)}
          {maxOffload && form.transporter && <span className="text-xs text-muted-foreground ms-1">{transLabel}</span>}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("git-containers.daysDelayed")}</p>
        <p
          className={cn(
            "text-sm font-medium",
            daysDelayed ? "text-destructive-soft-foreground" : "text-muted-foreground"
          )}
        >
          {daysDelayed ? `-${daysDelayed}d` : "—"}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("git-containers.offloadOverdue")}</p>
        <p className="text-sm font-medium">
          {container.isOverdue ? (
            <span className="text-destructive-soft-foreground">{t("git-containers.yes")}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </p>
      </div>
    </div>
  );
  return (
    <div className="space-y-4 pt-2">
      {!canEdit && <ContainerBelongsSection container={container} />}
      {/* ── Calculated read-only preview ── */}
      <div className="rounded-md border bg-muted/30 p-3 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("git-containers.calculatedReadOnly")}
        </p>
        {renderMaxOffload()}
      </div>

      <Separator />

      {/* ── Shop Name ── */}
      <LabelledInput
        label={t("git-containers.shopName")}
        wrapperClassName="space-y-1"
        placeholder={t("git-containers.eGAbcShop")}
        value={form.shopName}
        onChange={(e) => set("shopName", e.target.value)}
        disabled={!canEdit}
        data-testid="input-drawer-shop-name"
      />

      {/* ── ETA DAS ── */}
      <LabelledInput
        label={t("git-containers.etaDas")}
        wrapperClassName="space-y-1"
        type="date"
        value={form.eta}
        onChange={(e) => set("eta", e.target.value)}
        disabled={!canEdit}
        data-testid="input-drawer-eta"
      />

      {/* ── Transporter + Transport Fee ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">{t("git-containers.transporter")}</Label>
          <Select
            value={form.transporter || "__none"}
            onValueChange={(v) => set("transporter", v === "__none" ? "" : v)}
            disabled={!canEdit}
          >
            <SelectTrigger aria-label={t("git-containers.transporter")} data-testid="select-drawer-transporter">
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">—</SelectItem>
              <SelectItem value="FARHAT">{t("git-containers.farhat11d")}</SelectItem>
              <SelectItem value="CONTINENTAL">{t("git-containers.continental11d")}</SelectItem>
              <SelectItem value="KDOUH">{t("git-containers.kdouh12d")}</SelectItem>
              <SelectItem value="TRH">{t("git-containers.trh14d")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <LabelledNumericInput
          label={t("git-containers.transportFee")}
          wrapperClassName="space-y-1"
          placeholder="0"
          value={form.transportFee}
          onChange={(e) => set("transportFee", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-transport-fee"
        />
      </div>

      {/* ── Truck + Location ── */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <LabelledInput
          label={t("git-containers.truckNumberPlate")}
          wrapperClassName="space-y-1"
          placeholder={t("git-containers.t123abc")}
          value={form.numberPlate}
          onChange={(e) => set("numberPlate", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-plate"
        />
        <LabelledInput
          label={t("git-containers.location")}
          wrapperClassName="space-y-1"
          placeholder={t("git-containers.eGKasumbalesa")}
          value={form.trackingLocation}
          onChange={(e) => set("trackingLocation", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-location"
        />
      </div>

      {/* ── Border Date ── */}
      <div className="space-y-1">
        <Label htmlFor="drawer-border-date" className="text-xs">
          {t("git-containers.borderDate")}
        </Label>
        <Input
          type="date"
          value={form.borderDate}
          onChange={(e) => set("borderDate", e.target.value)}
          disabled={!canEdit}
          id="drawer-border-date"
          data-testid="input-drawer-border-date"
        />
        <p className="text-xs text-muted-foreground">{t("git-containers.usedCalculateMax")}</p>
      </div>

      {/* ── Declarant + Duty Fee ── */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <LabelledInput
          label={t("git-containers.declarantAgent")}
          wrapperClassName="space-y-1"
          placeholder={t("git-containers.eGAtlas")}
          value={form.agent}
          onChange={(e) => set("agent", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-agent"
        />
        <LabelledNumericInput
          label={t("git-containers.dutyFee")}
          wrapperClassName="space-y-1"
          placeholder="0"
          value={form.dutyFee}
          onChange={(e) => set("dutyFee", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-duty-fee"
        />
      </div>

      {/* ── Docs ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">{t("git-containers.docsReceived")}</Label>
          <div className="flex items-center gap-2 pt-1">
            <Switch
              aria-label={t("git-containers.docsReceived")}
              checked={form.docReceived}
              onCheckedChange={(v) => set("docReceived", v)}
              disabled={!canEdit}
              data-testid="switch-drawer-docs-received"
            />
            <span className="text-sm">{form.docReceived ? t("git-containers.yes") : t("git-containers.no")}</span>
          </div>
        </div>
        <LabelledInput
          label={t("git-containers.docsSentTransporter")}
          wrapperClassName="space-y-1"
          type="date"
          value={form.docsSentDate}
          onChange={(e) => set("docsSentDate", e.target.value)}
          disabled={!canEdit}
          data-testid="input-drawer-docs-sent"
        />
      </div>

      {/* ── Tracking Link ── */}
      <LabelledInput
        label={t("git-containers.trackingLink")}
        wrapperClassName="space-y-1"
        placeholder="https://…"
        value={form.trackingLink}
        onChange={(e) => set("trackingLink", e.target.value)}
        disabled={!canEdit}
        data-testid="input-drawer-tracking"
      />

      {/* ── Notes ── */}
      <LabelledTextarea
        label={t("git-containers.notes")}
        wrapperClassName="space-y-1"
        rows={3}
        placeholder={t("git-containers.additionalNotes")}
        value={form.trackingDescription}
        onChange={(e) => set("trackingDescription", e.target.value)}
        disabled={!canEdit}
        data-testid="input-drawer-notes"
      />

      {/* ── BL Docs ── */}
      <LabelledTextarea
        label={t("git-containers.blDocs")}
        wrapperClassName="space-y-1"
        rows={3}
        placeholder={t("git-containers.blDocumentNotes")}
        value={form.blDocs}
        onChange={(e) => set("blDocs", e.target.value)}
        disabled={!canEdit}
        data-testid="input-drawer-bl-docs"
      />
    </div>
  );
}

function ContainerBelongsSection({ container }: { container: ContainerDrawerFormProps["container"] }) {
  const { tNode } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-warning-soft-border bg-warning-soft text-xs text-warning-soft-foreground">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
      <span>{tNode("git-containers.containerBelongs", { companyName: <strong>{container.companyName}</strong> })}</span>
    </div>
  );
}
