import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Each protected action retains its own matching rules and server checks.
export function ConfirmationPhraseField({
  id,
  phrase,
  value,
  onChange,
  disabled,
  testId,
  autoFocus,
}: {
  id: string;
  phrase: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  testId?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="mt-4 space-y-2">
      <Label htmlFor={id} className="text-xs">
        Type{" "}
        <span dir="auto" className="font-mono font-semibold wrap-break-word">
          {phrase}
        </span>{" "}
        to confirm
      </Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus}
        disabled={disabled}
        data-testid={testId}
      />
    </div>
  );
}
