import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { salesToolsHubCatalog } from "@/i18n/catalog/sales-tools-hub";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

/** Up to two item names; a longer list shows the first and the rest on hover. */
export function TransferItemNames({ names }: { names: readonly string[] }) {
  const { tNode } = useModuleTranslation(salesToolsHubCatalog);
  return (
    <TooltipProvider>
      {names.length === 0 ? (
        <span className="text-muted-foreground/50 italic">—</span>
      ) : names.length <= 2 ? (
        <span>{names.join(", ")}</span>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-default underline decoration-dotted underline-offset-2">
              {names[0]}{" "}
              <span className="text-muted-foreground text-xs">
                {tNode("sales-tools-hub.more", { value: names.length - 1 })}
              </span>
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs">
            <ul className="text-xs space-y-0.5">
              {names.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      )}
    </TooltipProvider>
  );
}
