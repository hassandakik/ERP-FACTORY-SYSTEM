import type { DesignColorOption } from "@/hooks/useLabelDesignColors";

const defaultNames: Record<string, string> = {
  white: "Cream",
  purple: "Purple",
  green: "Green",
  gold: "Gold",
};

export function AutomaticBaleLabelDesign({
  slug,
  colors,
  testId,
}: {
  slug: string;
  colors: DesignColorOption[];
  testId?: string;
}) {
  const design = colors.find((option) => option.value === slug);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs"
      title="A4 banner set automatically from the article code"
      data-testid={testId}
    >
      <span
        aria-hidden="true"
        className="h-3 w-3 rounded-full border border-foreground/30"
        style={{ backgroundColor: design?.color }}
      />
      {design?.label ?? defaultNames[slug] ?? slug} · Auto
    </span>
  );
}
