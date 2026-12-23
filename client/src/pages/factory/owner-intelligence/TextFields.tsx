import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = { label: string; value: string; onChange: (value: string) => void };

export function DateField({ label, value, onChange }: Props) {
  return (
    <Label className="space-y-1 text-sm">
      <span>{label}</span>
      <Input type="date" className="h-9" value={value} onChange={(event) => onChange(event.target.value)} />
    </Label>
  );
}

export function NoteField({ label, value, onChange }: Props) {
  return (
    <Label className="space-y-1 text-sm">
      <span>{label}</span>
      <Input className="h-9" maxLength={500} value={value} onChange={(event) => onChange(event.target.value)} />
    </Label>
  );
}
