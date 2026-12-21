import type { CustomBusinessGrant } from "@shared/customBusinessActions";
import { Input } from "@/components/ui/input";

export function CustomDeleteWindowInput({
  grant,
  change,
  label,
  daysLabel = "Days",
  unlimitedLabel = "Unlimited",
}: {
  grant: CustomBusinessGrant;
  change: (grant: CustomBusinessGrant) => void;
  label: string;
  daysLabel?: string;
  unlimitedLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1">
        <input
          type="checkbox"
          aria-label={label + " " + unlimitedLabel}
          checked={grant.days === null}
          onChange={(event) => change({ ...grant, days: event.target.checked ? null : 1 })}
        />
        {unlimitedLabel}
      </label>
      {grant.days !== null && (
        <label className="flex items-center gap-1">
          {daysLabel}
          <Input
            type="number"
            aria-label={label + " " + daysLabel}
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            step={1}
            value={grant.days ?? 1}
            className="w-24"
            onChange={(event) => change({ ...grant, days: Number(event.target.value) })}
          />
        </label>
      )}
    </div>
  );
}
