import { zodResolver as baseZodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver } from "react-hook-form";

type ZodSchema = Parameters<typeof baseZodResolver>[0];

/**
 * Zod 4's input/output distinction is intentionally broader than the
 * form-value type used by these existing screens (coercion and defaults are
 * applied by the resolver). Keep that runtime behavior while exposing the
 * screen's explicit form type to react-hook-form.
 */
export function zodResolver<Input extends FieldValues, Context = object>(
  schema: ZodSchema
): Resolver<Input, Context, Input>;
export function zodResolver(schema: ZodSchema): Resolver<FieldValues, object, unknown> {
  return baseZodResolver(schema);
}
