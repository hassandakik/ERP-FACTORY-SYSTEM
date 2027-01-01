/**
 * Labelled fields for FormDialog. Each one ties its label, control, hint and
 * error message together (htmlFor/id, aria-invalid, aria-describedby) and
 * keeps the control's data-testid, so a migrated dialog keeps its test hooks.
 */
import * as React from "react";
import type { Control, FieldPath, FieldValues } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface BaseFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: React.ReactNode;
  /** Marks the label with "*" (the schema still decides what is valid). */
  required?: boolean;
  description?: React.ReactNode;
  testId?: string;
  disabled?: boolean;
  className?: string;
}

function FieldLabel({ label, required }: { label: React.ReactNode; required?: boolean }) {
  // The required mark is drawn by CSS so the label's accessible name stays the plain label text.
  return (
    <FormLabel className={cn(required && "after:ms-0.5 after:text-destructive after:content-['*']")}>{label}</FormLabel>
  );
}

function FieldFooter({ description }: { description?: React.ReactNode }) {
  return (
    <>
      {description ? <FormDescription>{description}</FormDescription> : null}
      {/* Validation messages are fixed sentences; the interface translator may rewrite them. */}
      <FormMessage data-i18n-ui="" />
    </>
  );
}

type TextInputProps = Omit<React.ComponentProps<typeof Input>, "name" | "value" | "onChange" | "onBlur" | "disabled">;

export function FormTextField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  description,
  testId,
  disabled,
  className,
  inputProps,
  transform,
  onValueChange,
}: BaseFieldProps<T> & {
  inputProps?: TextInputProps;
  /** Rewrites the typed text before it is stored (for example to upper case). */
  transform?: (value: string) => string;
  /** Runs after the form value changes (to update dependent fields). */
  onValueChange?: (value: string) => void;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FieldLabel label={label} required={required} />
          <FormControl>
            <Input
              {...inputProps}
              {...field}
              onChange={(event) => {
                const value = transform ? transform(event.target.value) : event.target.value;
                field.onChange(value);
                onValueChange?.(value);
              }}
              value={field.value ?? ""}
              disabled={disabled ?? field.disabled}
              aria-required={required || undefined}
              data-testid={testId}
            />
          </FormControl>
          <FieldFooter description={description} />
        </FormItem>
      )}
    />
  );
}

type NumberInputProps = Omit<
  React.ComponentProps<typeof NumericInput>,
  "name" | "value" | "onChange" | "onBlur" | "disabled"
>;

/** A number typed as text through NumericInput; the form value stays a string. */
export function FormNumberField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  description,
  testId,
  disabled,
  className,
  inputProps,
  onValueChange,
}: BaseFieldProps<T> & {
  inputProps?: NumberInputProps;
  /** Runs after the form value changes (to update dependent fields). */
  onValueChange?: (value: string) => void;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FieldLabel label={label} required={required} />
          <FormControl>
            <NumericInput
              {...inputProps}
              ref={field.ref}
              name={field.name}
              value={field.value ?? ""}
              onChange={(event) => {
                field.onChange(event.target.value);
                onValueChange?.(event.target.value);
              }}
              onBlur={field.onBlur}
              disabled={disabled ?? field.disabled}
              aria-required={required || undefined}
              data-testid={testId}
            />
          </FormControl>
          <FieldFooter description={description} />
        </FormItem>
      )}
    />
  );
}

type TextareaProps = Omit<React.ComponentProps<typeof Textarea>, "name" | "value" | "onChange" | "onBlur" | "disabled">;

export function FormTextareaField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  description,
  testId,
  disabled,
  className,
  textareaProps,
  onValueChange,
}: BaseFieldProps<T> & {
  textareaProps?: TextareaProps;
  /** Runs after the form value changes (to update dependent fields). */
  onValueChange?: (value: string) => void;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FieldLabel label={label} required={required} />
          <FormControl>
            <Textarea
              {...textareaProps}
              {...field}
              onChange={(event) => {
                field.onChange(event.target.value);
                onValueChange?.(event.target.value);
              }}
              value={field.value ?? ""}
              disabled={disabled ?? field.disabled}
              aria-required={required || undefined}
              data-testid={testId}
            />
          </FormControl>
          <FieldFooter description={description} />
        </FormItem>
      )}
    />
  );
}

export interface FormSelectOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
  testId?: string;
}

export function FormSelectField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  description,
  testId,
  disabled,
  className,
  options,
  placeholder,
  onValueChange,
}: BaseFieldProps<T> & {
  options: ReadonlyArray<FormSelectOption>;
  placeholder?: string;
  /** Runs after the form value changes (to update dependent fields). */
  onValueChange?: (value: string) => void;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FieldLabel label={label} required={required} />
          <Select
            value={field.value ?? ""}
            onValueChange={(value) => {
              field.onChange(value);
              onValueChange?.(value);
            }}
            disabled={disabled ?? field.disabled}
          >
            <FormControl>
              <SelectTrigger ref={field.ref} onBlur={field.onBlur} data-testid={testId}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {options.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  data-testid={option.testId}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldFooter description={description} />
        </FormItem>
      )}
    />
  );
}

export function FormCheckboxField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  testId,
  disabled,
  className,
}: Omit<BaseFieldProps<T>, "required">) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={cn("flex items-start gap-2 space-y-0", className)}>
          <FormControl>
            <Checkbox
              ref={field.ref}
              checked={Boolean(field.value)}
              onCheckedChange={(checked) => field.onChange(checked === true)}
              onBlur={field.onBlur}
              disabled={disabled ?? field.disabled}
              data-testid={testId}
            />
          </FormControl>
          <div className="grid gap-1 leading-none">
            <FormLabel className="text-sm font-normal">{label}</FormLabel>
            <FieldFooter description={description} />
          </div>
        </FormItem>
      )}
    />
  );
}
