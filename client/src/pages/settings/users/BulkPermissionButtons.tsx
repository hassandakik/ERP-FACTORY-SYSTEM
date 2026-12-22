import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import { setSelectedKeys } from "@shared/customTypeEditorTools";

export function BulkPermissionButtons({
  keys,
  current,
  update,
}: {
  keys: string[];
  current: string[];
  update: (keys: string[]) => void;
}) {
  const language = useApplicationLanguageCode();
  return (
    <div className="flex gap-2">
      {[true, false].map((enabled) => (
        <Button
          key={String(enabled)}
          variant="outline"
          size="sm"
          disabled={!keys.length}
          onClick={() => update(setSelectedKeys(current, keys, enabled))}
        >
          {customUserTypeText(enabled ? "selectShown" : "clearShown", language)}
        </Button>
      ))}
    </div>
  );
}
