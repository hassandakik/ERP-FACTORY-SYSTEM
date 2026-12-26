import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  Mail,
  Plus,
  Trash2,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Users,
  XCircle,
  Settings2,
  EyeOff,
  Eye,
  Loader2,
} from "lucide-react";
import { Recipient, ExportSettings, WaRecipient } from "./ExportCenterTypes";
import { apiRequest } from "@/lib/queryClient";
import { WhatsAppExportSection } from "./WhatsAppExportSection";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

interface RecipientsTabProps {
  emailRecipients: Recipient[];
  waGroups: WaRecipient[];
  waRecipients: WaRecipient[];
  dailyWaGroup?: WaRecipient;
  npWaGroup?: WaRecipient;
  exportSettings?: ExportSettings;
  gmailUser: string;
  setGmailUser: (u: string) => void;
  gmailPassword: string;
  setGmailPassword: (p: string) => void;
  showPassword: boolean;
  setShowPassword: (v: boolean | ((v: boolean) => boolean)) => void;
  savingGmail: boolean;
  saveGmailSettings: () => void;
}

/** Title of the email list. */
function EmailRecipientsHeading() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm font-semibold flex items-center gap-2">
        <Mail className="h-4 w-4" /> {t("settings-exports.emailRecipients")}
      </p>
    </div>
  );
}

export function RecipientsTab({
  emailRecipients,
  waRecipients,
  dailyWaGroup,
  npWaGroup,
  exportSettings,
  gmailUser,
  setGmailUser,
  gmailPassword,
  setGmailPassword,
  showPassword,
  setShowPassword,
  savingGmail,
  saveGmailSettings,
}: RecipientsTabProps) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const qc = useQueryClient();
  const [newEmail, setNewEmail] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const addEmailRecipient = useSaveAction({
    mutationFn: (email: string) => apiRequest("POST", "/api/export/recipients", { email }),
    success: t("settings-exports.recipientAdded"),
    onSaved: () => {
      setNewEmail("");
      void qc.invalidateQueries({ queryKey: ["/api/export/recipients"] });
    },
    errorTitle: t("settings-exports.saveFailed"),
  });

  const removeEmailRecipient = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/export/recipients/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["/api/export/recipients"] });
      toast({ title: t("settings-exports.recipientRemoved") });
    },
  });

  return (
    <div className="space-y-6 mt-4">
      {/* Email Recipients */}
      <div className="space-y-4">
        <EmailRecipientsHeading />
        <div className="flex gap-2">
          <Input
            type="email"
            aria-label={t("settings-exports.emailAddress")}
            placeholder={t("settings-exports.addEmailAddress")}
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newEmail) addEmailRecipient.mutate(newEmail);
            }}
            data-testid="input-new-recipient"
          />
          <Button
            onClick={() => newEmail && addEmailRecipient.mutate(newEmail)}
            disabled={!newEmail || addEmailRecipient.isPending}
            data-testid="button-add-recipient"
          >
            <Plus className="h-4 w-4 me-1" /> {t("settings-exports.add")}
          </Button>
        </div>
        {emailRecipients.length > 0 ? (
          <div className="rounded-md border divide-y">
            {emailRecipients.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 px-3 py-2"
                data-testid={`row-recipient-${r.id}`}
              >
                <span className="font-mono text-sm truncate">{r.email}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-muted-foreground hidden sm:block">
                    {new Date(r.created_at).toLocaleDateString()}
                  </span>
                  <Button
                    aria-label={t("settings-exports.remove")}
                    size="icon"
                    variant="ghost"
                    onClick={voidAsync(async () => {
                      if (await confirmDestructive(t("settings-exports.remove"))) removeEmailRecipient.mutate(r.id);
                    })}
                    disabled={removeEmailRecipient.isPending}
                    data-testid={`button-remove-recipient-${r.id}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4 border rounded-md">
            {t("settings-exports.noRecipientsYetAdd")}
          </p>
        )}
      </div>

      <Separator />

      {/* WhatsApp Recipients Summary */}
      <div className="space-y-4">
        <p className="text-sm font-semibold flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-success-soft-foreground" /> {t("settings-exports.whatsappRecipients")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-md border p-3 space-y-1">
            <p className="font-medium text-muted-foreground">{t("settings-exports.dailyExportGroup")}</p>
            {dailyWaGroup ? (
              <p className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground" />
                {dailyWaGroup.name}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-warning-soft-foreground">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t("settings-exports.notConfigured")}
              </p>
            )}
          </div>
          <div className="rounded-md border p-3 space-y-1">
            <p className="font-medium text-muted-foreground">{t("settings-exports.netPositionExportGroup")}</p>
            {npWaGroup ? (
              <p className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground" />
                {npWaGroup.name}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-warning-soft-foreground">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t("settings-exports.notConfigured")}
              </p>
            )}
          </div>
        </div>
        {waRecipients.length > 0 && (
          <div className="rounded-md border divide-y">
            {waRecipients.map((r) => (
              <RecipientRow key={r.id} r={r} />
            ))}
          </div>
        )}
      </div>

      <Separator />

      {/* Advanced Toggle */}
      <div className="space-y-4">
        <button
          className="flex items-center gap-2 text-sm font-semibold hover:underline"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          <Settings2 className="h-4 w-4" />
          {showAdvanced ? t("settings-exports.hideAdvancedSettings") : t("settings-exports.showAdvancedSettings")}
        </button>

        {showAdvanced && (
          <div className="space-y-6 pt-2">
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold">{t("settings-exports.whatsappExportMasterSettings")}</p>
                <p className="text-xs text-muted-foreground">{t("settings-exports.greenApiCredentialsAnd")}</p>
              </div>
              <WhatsAppExportSection />
            </div>

            <Separator />

            <div className="space-y-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold">{t("settings-exports.gmailSenderCredentials")}</p>
                <p className="text-xs text-muted-foreground">{t("settings-exports.usedForAllSystem")}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gmail-user" className="text-xs">
                    {t("settings-exports.gmailAddress")}
                  </Label>
                  <Input
                    type="email"
                    placeholder={exportSettings?.gmailUser || "sender@gmail.com"}
                    value={gmailUser}
                    onChange={(e) => setGmailUser(e.target.value)}
                    id="gmail-user"
                    data-testid="input-gmail-user"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="gmail-password" className="text-xs">
                    {t("settings-exports.appPassword")}
                  </Label>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      placeholder={t("settings-exports.xxxxXxxxXxxxXxxx")}
                      value={gmailPassword}
                      onChange={(e) => setGmailPassword(e.target.value)}
                      className="pe-10"
                      id="gmail-password"
                      data-testid="input-gmail-password"
                    />
                    <Button
                      aria-label={
                        showPassword ? t("settings-exports.hidePassword") : t("settings-exports.showPassword")
                      }
                      size="icon"
                      variant="ghost"
                      className="absolute end-0 top-0 h-full"
                      onClick={() => setShowPassword(!showPassword)}
                      type="button"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </div>
              <Button onClick={saveGmailSettings} disabled={savingGmail} data-testid="button-save-gmail">
                {savingGmail ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <Plus className="h-4 w-4 me-2" />}
                {t("settings-exports.saveCredentials")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RecipientRow({ r }: { r: WaRecipient }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="flex items-center gap-2 px-3 py-2" data-testid={`row-wa-recipient-${r.id}`}>
      {r.isGroup ? (
        <Users className="h-3.5 w-3.5 shrink-0 text-blue-500" />
      ) : (
        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-success-soft-foreground" />
      )}
      <span className="text-sm font-medium truncate">{r.name}</span>
      {r.isGroup && (
        <Badge variant="secondary" className="text-xs shrink-0">
          {t("settings-exports.group")}
        </Badge>
      )}
      {r.active ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground ms-auto shrink-0" />
      ) : (
        <XCircle className="h-3.5 w-3.5 text-muted-foreground ms-auto shrink-0" />
      )}
    </div>
  );
}
