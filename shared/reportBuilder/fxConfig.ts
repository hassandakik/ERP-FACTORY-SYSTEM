import { z } from "zod";

export const reportCurrencySchema = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .transform((code) => (code === "XOF" ? "CFA" : code));
export const fxClosingConfigSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("native"), currency: reportCurrencySchema }).strict(),
  z
    .object({ mode: z.literal("translated-usd"), maxRateAgeDays: z.number().int().min(0).max(365).default(30) })
    .strict(),
]);
export type FxClosingConfig = z.output<typeof fxClosingConfigSchema>;

export const FX_ACCOUNT_KINDS = ["ledger", "bank", "customer"] as const;
export const isFxAccountKind = (kind: string): boolean => (FX_ACCOUNT_KINDS as readonly string[]).includes(kind);
