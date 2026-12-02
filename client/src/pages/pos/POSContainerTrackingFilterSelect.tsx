// One labelled filter select for the POS container tracking toolbar.
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function POSContainerTrackingFilterSelect({
  label,
  testId,
  value,
  onChange,
  options,
}: {
  label: string;
  testId: string;
  value: string;
  onChange: (value: string) => void;
  /** [value, text] pairs; the first is normally the "all" choice. */
  options: ReadonlyArray<readonly [string, string]>;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-full min-w-0" data-testid={testId} aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map(([optionValue, text]) => (
          <SelectItem key={optionValue} value={optionValue}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** "All …" followed by each distinct value as its own label. */
export function withAllOption(allLabel: string, values: readonly string[]): Array<readonly [string, string]> {
  return [["all", allLabel], ...values.map((value) => [value, value] as const)];
}
