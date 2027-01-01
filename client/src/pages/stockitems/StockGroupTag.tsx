import { Badge } from "@/components/ui/badge";
import { tonePillClass, type ColorTone } from "@/lib/statusColors";

const GROUP_TONES: readonly ColorTone[] = ["blue", "teal", "pink", "amber", "cyan", "emerald", "orange", "rose"];

/** A stock group's name, or a dash without one; the same group always has the same colour. */
export function StockGroupTag({ id, name }: { id: number | null; name: string | null }) {
  if (!name) return <span className="text-xs">—</span>;
  return (
    <Badge variant="outline" className={tonePillClass(GROUP_TONES[(id ?? 0) % GROUP_TONES.length])}>
      {name}
    </Badge>
  );
}
