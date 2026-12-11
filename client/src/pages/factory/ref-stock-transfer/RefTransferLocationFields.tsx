import { Input } from "@/components/ui/input";
import type { RefTransferOptions } from "./refTransferShared";

export function RefTransferLocationFields({
  options,
  markLost,
  source,
  destination,
  notes,
  onSource,
  onDestination,
  onNotes,
}: {
  options: RefTransferOptions;
  markLost: boolean;
  source: string;
  destination: string;
  notes: string;
  onSource: (value: string) => void;
  onDestination: (value: string) => void;
  onNotes: (value: string) => void;
}) {
  const selectClass = "block w-full rounded-md border bg-background p-2";
  const toOption = (l: { id: number; name: string }) => (
    <option key={l.id} value={l.id}>
      {l.name}
    </option>
  );
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-1 text-sm">
          {markLost ? "Last known location (optional)" : "From location"}
          <select className={selectClass} value={source} onChange={(e) => onSource(e.target.value)}>
            <option value="">{markLost ? "All locations" : "Select source"}</option>
            {options.locations.map(toOption)}
          </select>
        </label>
        {!markLost && (
          <label className="space-y-1 text-sm">
            To location
            <select className={selectClass} value={destination} onChange={(e) => onDestination(e.target.value)}>
              <option value="">Select destination</option>
              {options.locations.filter((l) => String(l.id) !== source).map(toOption)}
            </select>
          </label>
        )}
        <label className="space-y-1 text-sm">
          Business date
          <Input value={options.businessDate} readOnly />
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        Notes
        <Input maxLength={500} value={notes} onChange={(e) => onNotes(e.target.value)} />
      </label>
    </>
  );
}
