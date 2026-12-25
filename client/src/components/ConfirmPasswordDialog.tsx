import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Lock, ShieldAlert } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

interface ConfirmPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
  action: string;
  description?: string;
}

export function ConfirmPasswordDialog({ open, onClose, onConfirmed, action, description }: ConfirmPasswordDialogProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setPassword("");
    setError("");
    setLoading(false);
  };

  const handleOpenChange = (v: boolean) => {
    if (!v) {
      reset();
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiRequest("POST", "/api/auth/confirm-password", { password });
      reset();
      onConfirmed();
    } catch (err) {
      setError(getErrorDetails(err).optionalMessage || "Incorrect password. Please try again.");
      setPassword("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-sm">
        <ConfirmPasswordDialogHeader />

        <form onSubmit={voidAsync(handleSubmit)} className="space-y-4">
          <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 flex gap-2">
            <ShieldAlert className="h-4 w-4 text-warning-soft-foreground shrink-0 mt-0.5" />
            <div className="text-sm text-warning-soft-foreground">
              <p className="font-medium">{action}</p>
              {description && <p className="text-xs mt-0.5 opacity-80">{description}</p>}
            </div>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cpd-password">{t("panels.yourPassword")}</Label>
            <Input
              id="cpd-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("panels.enterPassword")}
              autoFocus
              autoComplete="current-password"
              data-testid="input-confirm-password"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              data-testid="button-cancel-confirm-password"
            >
              {t("panels.cancel")}
            </Button>
            <Button type="submit" disabled={loading || !password} data-testid="button-submit-confirm-password">
              {loading ? t("panels.verifying") : t("panels.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmPasswordDialogHeader() {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Lock className="h-4 w-4 text-muted-foreground" />
        {t("panels.confirmPassword")}
      </DialogTitle>
    </DialogHeader>
  );
}
