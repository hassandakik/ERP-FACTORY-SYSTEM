import type { ComponentProps } from "react";

/** The file chooser behind a visible button: never shown, but still named for assistive technology. */
export function HiddenFileInput(props: Omit<ComponentProps<"input">, "type" | "className"> & { "aria-label": string }) {
  return <input type="file" className="hidden" {...props} />;
}
