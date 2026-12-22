import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import type { CustomUserType } from "@shared/customUserTypes";
import { CUSTOM_TYPE_PRESETS, newCustomType } from "@shared/customTypeEditorTools";

export function CustomTypeStart({ edit, pending }: { edit: (entry: CustomUserType) => void; pending: boolean }) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  return (
    <section className="space-y-2 rounded border p-3">
      <h3 className="font-medium">{tr("preset")}</h3>
      <p className="text-sm text-muted-foreground">{tr("presetHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => edit(newCustomType(crypto.randomUUID()))}>
          {tr("blank")}
        </Button>
        {CUSTOM_TYPE_PRESETS.map((preset) => (
          <Button
            key={preset}
            variant="outline"
            disabled={pending}
            onClick={() => edit(newCustomType(crypto.randomUUID(), tr(preset), preset))}
          >
            {tr(preset)}
          </Button>
        ))}
      </div>
    </section>
  );
}
