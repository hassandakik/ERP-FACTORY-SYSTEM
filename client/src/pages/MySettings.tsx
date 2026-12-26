import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KeyRound } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DateFormatSettingsCard } from "@/pages/settings/DateFormatSettingsCard";
import { FloatingWidgetsSettingsCard } from "@/pages/settings/FloatingWidgetsSettingsCard";
import { ChristmasModePreferenceCard } from "@/pages/settings/ChristmasModePreferenceCard";
import { TwoFactorSettingsCard } from "@/pages/settings/TwoFactorSettingsCard";
import { MIN_PASSWORD_LENGTH, isPasswordTooShort } from "@shared/passwordPolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsCatalog } from "@/i18n/catalog/settings";

export default function MySettings() {
  const { t } = useModuleTranslation(settingsCatalog);
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", "/api/me/password", {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || t("settings.failedToChangePassword"));
      }
      return res.json();
    },
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setClientError(null);
      toast({ title: t("settings.passwordChanged"), description: t("settings.yourPasswordHasBeen") });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      setClientError(error.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);

    if (!currentPassword) {
      setClientError(t("settings.currentPasswordIsRequired"));
      return;
    }
    if (!newPassword) {
      setClientError(t("settings.newPasswordIsRequired"));
      return;
    }
    if (isPasswordTooShort(newPassword)) {
      setClientError(t("settings.newPasswordMustBe", { MIN_PASSWORD_LENGTH }));
      return;
    }
    if (newPassword !== confirmPassword) {
      setClientError(t("settings.newPasswordAndConfirmation"));
      return;
    }

    changePasswordMutation.mutate();
  };

  return (
    <div className="p-6 max-w-md mx-auto space-y-6">
      <PageHeader title={t("settings.mySettings")} />
      <ChristmasModePreferenceCard />

      <DateFormatSettingsCard />

      <FloatingWidgetsSettingsCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" />
            {t("settings.changePassword")}
          </CardTitle>
          <CardDescription>{t("settings.updateYourLoginPassword")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="input-current-password">{t("settings.currentPassword")}</Label>
              <Input
                id="input-current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                data-testid="input-current-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="input-new-password">{t("settings.newPassword")}</Label>
              <Input
                id="input-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                data-testid="input-new-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="input-confirm-password">{t("settings.confirmNewPassword")}</Label>
              <Input
                id="input-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                data-testid="input-confirm-password"
              />
            </div>

            {clientError && (
              <p className="text-sm text-destructive" data-testid="text-password-error">
                {clientError}
              </p>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={changePasswordMutation.isPending}
              data-testid="button-change-password"
            >
              {changePasswordMutation.isPending ? t("settings.saving") : t("settings.changePassword")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <TwoFactorSettingsCard />
    </div>
  );
}
