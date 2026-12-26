/**
 * An error written inside a page, with the "i" that explains it. Use it in
 * place of the element that holds the message:
 *
 *   <ErrorText className="text-sm text-destructive">{error.message}</ErrorText>
 */
import type { HTMLAttributes } from "react";
import { ErrorHelpButton } from "./ErrorHelpButton";

interface ErrorTextProps extends HTMLAttributes<HTMLElement> {
  as?: "p" | "div" | "span" | "section";
}

export function ErrorText({ as: Tag = "p", children, ...props }: ErrorTextProps) {
  return (
    <Tag {...props}>
      {children}
      <ErrorHelpButton />
    </Tag>
  );
}
