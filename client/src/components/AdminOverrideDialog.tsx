import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldAlert } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AlertPanel } from "@/components/AlertPanel";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

interface AdminOverrideDialogProps {
  open: boolean;
  actionLabel?: string;
  onSuccess: () => void;
  onCancel: () => void;
}

/**
 * AdminOverrideDialog — verifies admin credentials against
 * `/api/factory/admin-verify` before invoking `onSuccess`. Built on top of
 * the canonical {@link ConfirmDialog} primitive.
 */
/** The server says whether these are an administrator's sign-in details. */
async function verifyAdministrator(username: string, password: string) {
  const res = await apiRequest("POST", "/api/factory/admin-verify", { username, password });
  return res.json();
}

export function AdminOverrideDialog({ open, actionLabel, onSuccess, onCancel }: AdminOverrideDialogProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  // The override only unlocks a change to an existing record, which read-only roles never make.
  const recordChanges = useExistingRecordChangeAccess();

  useEffect(() => {
    if (!open) {
      setUsername("");
      setPassword("");
      setErrorMsg("");
    }
  }, [open]);

  const verifyMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return verifyAdministrator(username.trim(), password);
    },
    errorTitle: shownOnScreen,
  });

  const handleConfirm = async () => {
    setErrorMsg("");
    if (!username.trim() || !password) {
      setErrorMsg(t("panels.pleaseEnterBothUsername"));
      throw new Error(t("panels.validation"));
    }
    try {
      await verifyMutation.mutateAsync();
      onSuccess();
    } catch (err) {
      setPassword("");
      setErrorMsg(getErrorDetails(err).optionalMessage || t("panels.invalidCredentialsTryAgain"));
      throw err;
    }
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) onCancel();
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={t("panels.adminAuthorizationRequired")}
      description={
        actionLabel ? t("panels.requiresAdminAccessPlease", { actionLabel }) : t("panels.thisActionRequiresAdmin")
      }
      icon={ShieldAlert}
      tone="warning"
      confirmText={verifyMutation.isPending ? t("panels.verifying2") : t("panels.confirm")}
      confirmDisabled={!recordChanges.allowed || !username.trim() || !password}
      loading={verifyMutation.isPending}
      onConfirm={handleConfirm}
      onCancel={onCancel}
      data-testid="dialog-admin-override"
    >
      <div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="admin-override-username">{t("panels.adminUsername")}</Label>
          <Input
            id="admin-override-username"
            data-testid="input-admin-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("panels.username")}
            autoComplete="off"
            disabled={verifyMutation.isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="admin-override-password">{t("panels.adminPassword")}</Label>
          <Input
            id="admin-override-password"
            data-testid="input-admin-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("panels.password")}
            autoComplete="current-password"
            disabled={verifyMutation.isPending}
          />
        </div>
        {recordChanges.reason && (
          <AlertPanel tone="warning" description={recordChanges.reason} data-testid="text-admin-override-read-only" />
        )}
        {errorMsg && <AlertPanel tone="destructive" description={errorMsg} data-testid="text-admin-override-error" />}
      </div>
    </ConfirmDialog>
  );
}
