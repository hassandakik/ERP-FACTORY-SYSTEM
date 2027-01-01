import { CodeLabel } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
import {
  CalendarDays,
  Gift,
  Globe2,
  Layers3,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  TreePine,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { type ChristmasEffectKey } from "@/hooks/useChristmasMode";
import { useChristmasModeSettingsCardState } from "./useChristmasModeSettingsCardState";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog, settingsPreferencesText } from "@/i18n/catalog/settings-preferences";

const EFFECT_CONTROLS = [
  {
    key: "snowfall",
    get name() {
      return settingsPreferencesText("settings-preferences.snowfallSnowCaps");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.fallingSnowAndSubtle");
    },
    icon: Snowflake,
  },
  {
    key: "santa",
    get name() {
      return settingsPreferencesText("settings-preferences.santaFlyover");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.reindeerGoldenSparklesAnd");
    },
    icon: Sparkles,
  },
  {
    key: "garlands",
    get name() {
      return settingsPreferencesText("settings-preferences.garlandLights");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.pineGarlandsGlowingLights");
    },
    icon: TreePine,
  },
  {
    key: "countdown",
    get name() {
      return settingsPreferencesText("settings-preferences.christmasCountdown");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.compactLiveCountdownNear");
    },
    icon: CalendarDays,
  },
  {
    key: "gifts",
    get name() {
      return settingsPreferencesText("settings-preferences.surpriseGifts");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.optionalSeasonalGiftAnd");
    },
    icon: Gift,
  },
  {
    key: "ambient",
    get name() {
      return settingsPreferencesText("settings-preferences.ambientChristmasCorner");
    },
    get description() {
      return settingsPreferencesText("settings-preferences.aTastefulCompactChristmas");
    },
    icon: TreePine,
  },
] as const satisfies ReadonlyArray<{
  key: ChristmasEffectKey;
  name: string;
  description: string;
  icon: typeof Snowflake;
}>;

/** Accessible only from Developer Settings; the server independently enforces it. */
export function ChristmasModeSettingsCard() {
  const { t, tNode } = useModuleTranslation(settingsPreferencesCatalog);
  const {
    configQuery,
    search,
    setSearch,
    enabled,
    selectedIds,
    visuals,
    selectedSet,
    filteredUsers,
    changed,
    loading,
    saving,
    edit,
    toggleUser,
    save,
  } = useChristmasModeSettingsCardState();
  const renderShieldCheck = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/30 p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {enabled && selectedIds.length > 0
            ? t("settings-preferences.enabledForSelectedUsers", {
                count: selectedIds.length,
                count2: String(selectedIds.length),
              })
            : t("settings-preferences.noUsersWillSee")}
        </span>
      </div>
      <Button
        type="button"
        onClick={save}
        disabled={!changed || loading || saving}
        data-testid="button-save-christmas-access"
      >
        {saving ? t("settings-preferences.saving") : t("settings-preferences.saveChanges")}
      </Button>
    </div>
  );
  return (
    <Card className="max-w-3xl" data-testid="settings-christmas-mode-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Snowflake className="h-5 w-5 text-brand-soft-foreground" aria-hidden="true" />
          {t("settings-preferences.christmasMode")}
        </CardTitle>
        <CardDescription>{t("settings-preferences.selectWhoCanUse")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {configQuery.isError ? (
          <ErrorText role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            {t("settings-preferences.couldNotLoadChristmas")}
            <Button type="button" variant="outline" size="sm" onClick={() => void configQuery.refetch()}>
              {t("settings-preferences.retry")}
            </Button>
          </ErrorText>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4 rounded-xl border bg-muted/20 p-4">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold">{t("settings-preferences.masterChristmasModeSwitch")}</p>
                <p className="text-xs text-muted-foreground">{t("settings-preferences.onlyTheSelectedAccounts")}</p>
              </div>
              <Switch
                aria-label={t("settings-preferences.enableChristmasModeFor")}
                data-testid="settings-switch-christmas-mode"
                checked={enabled}
                disabled={loading || saving}
                onCheckedChange={(next) => edit({ enabled: next })}
              />
            </div>
            <section className="rounded-2xl border bg-muted/40 p-4 shadow-sm" data-testid="christmas-control-center">
              <div className="mb-4 flex items-center gap-3">
                <span className="rounded-xl border border-warning-soft-border bg-warning-soft p-2.5 text-warning-soft-foreground">
                  <Gift className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-semibold text-base">{t("settings-preferences.christmasControlCenter")}</h3>
                  <p className="text-xs text-muted-foreground">
                    {t("settings-preferences.personalizedFestiveDetailsAcro")}
                  </p>
                </div>
              </div>
              <div className="divide-y rounded-xl border bg-background/60">
                {EFFECT_CONTROLS.map((effect) => {
                  const Icon = effect.icon;
                  return (
                    <div key={effect.key} className="flex items-center justify-between gap-3 p-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="shrink-0 rounded-lg bg-primary/10 p-2 text-primary">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold">{effect.name}</span>
                          <span className="block text-xs text-muted-foreground">{effect.description}</span>
                        </span>
                      </span>
                      <Switch
                        checked={visuals.effects[effect.key]}
                        disabled={loading || saving}
                        aria-label={t("settings-preferences.enable", { name: String(effect.name) })}
                        data-testid={`christmas-effect-${effect.key}`}
                        onCheckedChange={(next) =>
                          edit({ visuals: { ...visuals, effects: { ...visuals.effects, [effect.key]: next } } })
                        }
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Layers3 className="h-4 w-4 text-muted-foreground" /> {t("settings-preferences.intensity")}
                </span>
                <ToggleGroup aria-label={t("settings-preferences.christmasAnimationIntensity")}>
                  {(["subtle", "balanced", "full"] as const).map((intensity) => (
                    <ToggleGroupItem
                      pressed={visuals.intensity === intensity}
                      key={intensity}
                      disabled={loading || saving}
                      data-testid={`christmas-intensity-${intensity}`}
                      onClick={() => edit({ visuals: { ...visuals, intensity } })}
                    >
                      {intensity === "full" ? t("settings-preferences.fullChristmas") : <CodeLabel code={intensity} />}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{t("settings-preferences.balancedIsTheDefault")}</p>
            </section>
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    {t("settings-preferences.usersAllowedToSee")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("settings-preferences.selectIndividualUsersNew")}</p>
                </div>
                <span
                  className="shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold"
                  data-testid="christmas-selected-count"
                >
                  {tNode("settings-preferences.selected", { count: selectedIds.length })}
                </span>
              </div>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label={t("settings-preferences.searchChristmasModeUsers")}
                  placeholder={t("settings-preferences.searchUsersByUsername")}
                  className="ps-9"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  disabled={loading || saving}
                />
              </div>
              <div
                className="max-h-72 overflow-y-auto rounded-xl border bg-background divide-y"
                role="group"
                aria-label={t("settings-preferences.allowedChristmasModeUsers")}
                data-testid="christmas-user-list"
              >
                {loading ? (
                  <p className="p-4 text-sm text-muted-foreground">{t("settings-preferences.loadingActiveUsers")}</p>
                ) : filteredUsers.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    {search
                      ? t("settings-preferences.noMatchingUsers")
                      : t("settings-preferences.noActiveUsersAvailable")}
                  </p>
                ) : (
                  filteredUsers.map((user) => (
                    <div key={user.id} className="flex items-center gap-3 px-3 py-3 text-sm hover:bg-muted/40">
                      <Checkbox
                        id={`christmas-user-${user.id}`}
                        checked={selectedSet.has(user.id)}
                        disabled={saving}
                        onCheckedChange={(checked) => toggleUser(user.id, checked === true)}
                        aria-label={t("settings-preferences.allowChristmasModeFor", {
                          username: String(user.username),
                        })}
                      />
                      <label
                        htmlFor={`christmas-user-${user.id}`}
                        className="min-w-0 flex-1 cursor-pointer truncate font-medium"
                      >
                        {user.username}
                      </label>
                      <span className="text-xs text-muted-foreground">
                        {selectedSet.has(user.id) ? t("settings-preferences.allowed") : t("settings-preferences.off")}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
            {renderShieldCheck()}
            <p className="flex items-start gap-2 text-xs text-muted-foreground" role="status">
              <Globe2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t("settings-preferences.accessIsPerUser")}</span>
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
