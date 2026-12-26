import type { Dispatch, SetStateAction } from "react";
import { useRef, useState, type ReactNode } from "react";
import { LockKeyhole, Settings, ShieldAlert } from "lucide-react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { printingCatalog } from "@/i18n/catalog/printing";

export function PrintSettingsAccess({ children }: { children: (close: () => void) => ReactNode }) {
  const company = useOptionalCompany();
  const selected = company?.selectedCompany;
  const available = !!selected && !company?.isSyncingCompany && !company?.isCheckingCompanySession;
  return (
    <PrintSettingsAccessSession
      key={`${selected?.id}:${selected?.role}:${available}`}
      privileged={hasRolePermission(selected?.role, "company.privileged")}
      available={available}
    >
      {children}
    </PrintSettingsAccessSession>
  );
}

function PrintSettingsAccessSession({
  children,
  privileged,
  available,
}: {
  children: (close: () => void) => ReactNode;
  privileged: boolean;
  available: boolean;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  const [stage, setStage] = useState<"closed" | "approval" | "settings">("closed");
  const [checking, setChecking] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const busy = useRef(false);
  const { toast } = useToast();
  const close = () => {
    setStage("closed");
    setUsername("");
    setPassword("");
  };

  async function verify(credentials: { username?: string; password?: string }) {
    if (!available || busy.current) return;
    busy.current = true;
    setChecking(true);
    try {
      const response = await apiRequest("POST", API.factory.printSettingsAuthorize.path, credentials);
      const result: { authorized?: boolean } = await response.json();
      if (result.authorized !== true) {
        if (credentials.username) throw new Error("Authorization was refused.");
        setStage("approval");
        return;
      }
      setStage("settings");
    } finally {
      // Credentials are never kept after an authorization attempt.
      setUsername("");
      setPassword("");
      setChecking(false);
      busy.current = false;
    }
  }
  const requestAccess = async () => {
    if (!privileged) {
      setStage("approval");
      return;
    }
    try {
      await verify({});
    } catch {
      toast({
        title: t("printing.unableVerifyPrint"),
        description: t("printing.connectErpTryAgain"),
        variant: "destructive",
      });
    }
  };
  // Nothing in the settings dialog is mounted until live authorization succeeds.
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-testid="button-label-print-settings"
        disabled={!available || checking}
        onClick={voidAsync(requestAccess)}
      >
        {privileged ? <Settings className="w-4 h-4 me-1" /> : <LockKeyhole className="w-4 h-4 me-1" />}
        {t("printing.printSettings")}
      </Button>
      <ConfirmDialog
        open={available && stage === "approval"}
        onOpenChange={(next) => {
          if (!next && !busy.current) {
            setStage((current) => (current === "approval" ? "closed" : current));
            setUsername("");
            setPassword("");
          }
        }}
        title={t("printing.printSettingsLocked")}
        description={t("printing.enterAuthorizedAdmin")}
        icon={ShieldAlert}
        tone="warning"
        confirmText={t("printing.authorize")}
        loading={checking}
        confirmDisabled={!username.trim() || !password || !available}
        onConfirm={async () => {
          await verify({ username: username.trim(), password });
        }}
      >
        <UsernameSection
          username={username}
          setUsername={setUsername}
          checking={checking}
          password={password}
          setPassword={setPassword}
        />
      </ConfirmDialog>
      {available && stage === "settings" && children(close)}
    </>
  );
}

function UsernameSection({
  username,
  setUsername,
  checking,
  password,
  setPassword,
}: {
  username: string;
  setUsername: Dispatch<SetStateAction<string>>;
  checking: boolean;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  return (
    <div className="space-y-3">
      <Label htmlFor="print-approver-username">{t("printing.username")}</Label>
      <Input
        id="print-approver-username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="off"
        disabled={checking}
      />
      <Label htmlFor="print-approver-password">{t("printing.password")}</Label>
      <Input
        id="print-approver-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="off"
        disabled={checking}
      />
    </div>
  );
}
