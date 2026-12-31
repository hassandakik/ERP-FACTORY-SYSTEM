import { settingsAiAssistantCatalog } from "@/i18n/catalog/settings-ai-assistant";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

/** What a named person enters in their AI assistant. */
export function AiAssistantInstructions({ address, clientIds }: { address: string; clientIds: string[] }) {
  const { t } = useModuleTranslation(settingsAiAssistantCatalog);
  const values = [
    { label: t("settings-ai-assistant.address"), value: address },
    { label: t("settings-ai-assistant.clientId"), value: clientIds.join(" / ") },
  ];
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{t("settings-ai-assistant.howTo")}</h3>
      <ol className="list-decimal space-y-1 ps-5 text-sm">
        <li>{t("settings-ai-assistant.stepAdd")}</li>
        <li>
          {t("settings-ai-assistant.stepValues")}
          <dl className="mt-1 space-y-1">
            {values.map(({ label, value }) => (
              <div key={label} className="flex flex-wrap gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd dir="ltr" className="select-all break-all font-mono">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </li>
        <li>{t("settings-ai-assistant.stepSignIn")}</li>
      </ol>
    </section>
  );
}
