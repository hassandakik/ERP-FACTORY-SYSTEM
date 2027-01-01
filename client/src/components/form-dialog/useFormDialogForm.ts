import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback } from "react";
import {
  get,
  useForm,
  type DefaultValues,
  type FieldPath,
  type FieldPathValue,
  type FieldValues,
  type UseFormReturn,
} from "react-hook-form";
import type { z } from "zod";

/**
 * The form behind a FormDialog: zod validation, errors shown once a field is
 * left (then re-checked on every change), focus on the first invalid field.
 * Values are the schema's input (what the fields hold); parse again in
 * onSubmit if the schema transforms them.
 */
export function useFormDialogForm<T extends FieldValues>(schema: z.ZodType<T, T>, defaultValues: DefaultValues<T>) {
  return useForm<T>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onTouched",
    reValidateMode: "onChange",
  });
}

/**
 * The form behind a FormDialog whose values the screen already keeps in its own state (shared with
 * other parts of the page). The form follows that state, so give each field an `onValueChange` that
 * updates it; typed values then never count as unsaved changes.
 */
export function useLinkedDialogForm<T extends FieldValues>(values: T) {
  return useForm<T>({ values, mode: "onChange" });
}

/**
 * One value of a FormDialog's form as [value, setValue], for a control that is
 * not one of the Form…Field pieces (a picker, a list of lines, a switch).
 * The setter takes a value or a function of the previous one and counts as an
 * unsaved change. Call it where useFormDialogForm is called.
 */
export function useFormDialogValue<T extends FieldValues, K extends FieldPath<T>>(form: UseFormReturn<T>, name: K) {
  type Value = FieldPathValue<T, K>;
  const setValue = useCallback(
    (next: Value | ((previous: Value) => Value)) => {
      const current = form.getValues(name);
      const value = typeof next === "function" ? (next as (previous: Value) => Value)(current) : next;
      // The same value again is not an unsaved change.
      if (Object.is(value, current)) return;
      // The form library cannot compare an emptied value with a saved object (a chosen file).
      const saved: unknown = get(form.control._defaultValues, name);
      const emptiesObject = value == null && typeof saved === "object" && saved !== null;
      form.setValue(name, value, { shouldDirty: !emptiesObject, shouldValidate: true });
    },
    [form, name]
  );
  return [form.watch(name), setValue] as const;
}
