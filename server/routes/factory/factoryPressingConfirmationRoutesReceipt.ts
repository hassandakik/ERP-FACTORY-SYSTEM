// Extracted from ./factoryPressingConfirmationRoutes.ts to keep that module under the source-size cap.
import type { Response } from "express";
import { z, ZodError } from "zod";
import { factoryPressingConfirmations } from "@shared/schema";
import { ActiveCompanyPermissionContextError } from "../../services/security/activeCompanyPermissionContext";
import { logger } from "../../lib/logger";

export const confirmSchema = z
  .object({
    barcode: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/),
    assignmentId: z.number().int().positive(),
    machineId: z.number().int().positive(),
    requestId: z.string().uuid(),
    deviceCapturedAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export type ConfirmInput = z.infer<typeof confirmSchema>;

export class ConfirmationError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export function normalizeReference(value: string): string {
  return value.trim().toUpperCase();
}

export function safeDeviceTimestamp(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

/** A queued scan is dated by its device clock only within these bounds. */
export const DEVICE_CAPTURE_MAX_AGE_MS = 36 * 60 * 60 * 1000;
export const DEVICE_CAPTURE_MAX_AHEAD_MS = 2 * 60 * 1000;

export type PressingScanTime = { confirmedAt: Date; source: "server" | "device" | "server_fallback" };

/**
 * When a scan happened (audit S-15). A scan queued offline used to be dated when
 * it reached the server, so a night shift's scans synced in the morning counted
 * in the next day's production. The device capture time is used when it is
 * plausible: not more than two minutes ahead of the server (clock skew; capped
 * at now) and not older than 36 hours. Otherwise the scan is dated on receipt
 * and flagged `server_fallback` for a supervisor.
 */
export function pressingScanTime(deviceCapturedAt: Date | null, now: Date): PressingScanTime {
  if (!deviceCapturedAt) return { confirmedAt: now, source: "server" };
  const ageMs = now.getTime() - deviceCapturedAt.getTime();
  if (ageMs < -DEVICE_CAPTURE_MAX_AHEAD_MS || ageMs > DEVICE_CAPTURE_MAX_AGE_MS) {
    return { confirmedAt: now, source: "server_fallback" };
  }
  return { confirmedAt: ageMs < 0 ? now : deviceCapturedAt, source: "device" };
}

export function sendFailure(res: Response, error: unknown): void {
  if (error instanceof ConfirmationError) {
    res.status(error.httpStatus).json({ code: error.code, message: error.message, ...error.details });
    return;
  }
  if (error instanceof ActiveCompanyPermissionContextError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  if (error instanceof ZodError) {
    res
      .status(400)
      .json({ code: "INVALID_PRESSING_SCAN", message: "Invalid pressing barcode request", issues: error.issues });
    return;
  }
  logger.error("Factory pressing confirmation failed", { error });
  res.status(500).json({
    code: "PRESSING_CONFIRMATION_FAILED",
    message: "Could not confirm pressing. Please retry with the same request ID.",
  });
}

export function receipt(row: typeof factoryPressingConfirmations.$inferSelect, replayed = false) {
  return {
    id: row.id,
    status: "PRESSING_COMPLETED" as const,
    referenceNumber: row.referenceNumber,
    articleCode: row.articleCode,
    productName: row.productName,
    weightKg: row.weightKg,
    baleId: row.baleId,
    machineId: row.machineId,
    machineName: row.machineNameSnapshot,
    operatorUserId: row.userId,
    assignmentId: row.assignmentId,
    sessionId: row.sessionId,
    shiftId: row.shiftId,
    confirmedAt: row.confirmedAt.toISOString(),
    confirmedAtSource: row.confirmedAtSource,
    receivedAt: (row.receivedAt ?? row.confirmedAt).toISOString(),
    deviceCapturedAt: row.deviceCapturedAt?.toISOString() ?? null,
    productionDate: row.productionDate,
    timezoneName: row.timezoneName,
    requestId: row.requestId,
    replayed,
    inventoryFinalized: false,
  };
}
