import { Snowflake } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useChristmasMode } from "@/hooks/useChristmasMode";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";
import { saveErrorToast } from "@/lib/saveErrorToast";

/**
 * Visible in My Settings to accounts a Developer has explicitly allowlisted.
 * This personal preference never changes the Developer master switch or list.
 */
export function ChristmasModePreferenceCard() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { toast } = useToast();
  const { settingQuery, updatePersonalPreference } = useChristmasMode();
  const setting = settingQuery.data;

  if (setting?.available !== true) return null;

  return (
    <Card data-testid="my-settings-christmas-mode">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Snowflake className="h-4 w-4 text-brand-soft-foreground" aria-hidden="true" />
          {t("settings-preferences.christmasMode")}
        </CardTitle>
        <CardDescription>{t("settings-preferences.yourPersonalChoiceFor")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">{t("settings-preferences.showChristmasDecorations")}</p>
            <p className="text-xs text-muted-foreground">{t("settings-preferences.turnOffAllChristmas")}</p>
          </div>
          <Switch
            aria-label={t("settings-preferences.showChristmasModeOn")}
            data-testid="switch-my-christmas-mode"
            checked={setting.preferenceEnabled === true}
            disabled={updatePersonalPreference.isPending}
            onCheckedChange={(enabled) =>
              updatePersonalPreference.mutate(enabled, {
                onSuccess: () =>
                  toast({
                    title: enabled
                      ? t("settings-preferences.christmasModeTurnedOn")
                      : t("settings-preferences.christmasModeTurnedOff"),
                    description: enabled
                      ? t("settings-preferences.youLlSeeThe")
                      : t("settings-preferences.yourAccountWillNo"),
                  }),
                onError: saveErrorToast(toast, { title: t("settings-preferences.couldnTUpdateChristmas") }),
              })
            }
          />
        </div>
        {setting.enabled && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            data-testid="button-preview-christmas-santa"
            onClick={() => window.dispatchEvent(new Event("christmas:sleigh-preview"))}
          >
            {t("settings-preferences.previewSantaNow")}
          </Button>
        )}
        {setting.enabled && setting.visuals?.effects.gifts && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 ms-2"
            data-testid="button-preview-christmas-gift"
            onClick={() => window.dispatchEvent(new Event("christmas:gift-preview"))}
          >
            {t("settings-preferences.previewAFestiveGift")}
          </Button>
        )}
        {!setting.enabled && setting.preferenceEnabled && (
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {t("settings-preferences.yourPreferenceIsOn")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
