import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type DefaultValues, type FieldValues, type Resolver } from "react-hook-form";
import type { z } from "zod";

/**
 * The form behind a FormDialog: zod validation, errors shown once a field is
 * left (then re-checked on every change), focus on the first invalid field.
 * Values are the schema's input (what the fields hold); parse again in
 * onSubmit if the schema transforms them.
 */
export function useFormDialogForm<T extends FieldValues>(schema: z.ZodType<T, T>, defaultValues: DefaultValues<T>) {
  return useForm<T>({
    resolver: zodResolver(schema as never) as unknown as Resolver<T>,
    defaultValues,
    mode: "onTouched",
    reValidateMode: "onChange",
  });
}
