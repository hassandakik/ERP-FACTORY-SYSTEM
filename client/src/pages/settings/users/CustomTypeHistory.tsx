import { formatDateTime } from "@/lib/format/dates";
import type { TypeEditorData } from "@shared/customUserTypes";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";

export function CustomTypeHistory({ history = [] }: { history?: TypeEditorData["history"] }) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer font-medium">{tr("history")}</summary>
      {!history.length && <p className="py-2 text-sm">{tr("noHistory")}</p>}
      <div className="max-h-80 space-y-2 overflow-auto">
        {history.map((event) => (
          <details key={event.id} className="border-t py-2 text-sm">
            <summary className="cursor-pointer">
              {formatDateTime(event.createdAt, { language })} · {event.username} · {event.action}
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all text-xs">
              {JSON.stringify(event.changes, null, 2)}
            </pre>
          </details>
        ))}
      </div>
    </details>
  );
}
