/**
 * Pressing scans saved on the device: the sync panel shows waiting scans as
 * not yet counted, retries only when online and something is outstanding, and
 * shows a server record number once a receipt arrives. The general ERP
 * offline queue never takes pressing requests; pressing has its own outbox.
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PressingOfflineQueueStatus from "@/pages/factory/bale-stock-entry/PressingOfflineQueueStatus";
import { isSafeToQueue } from "@/lib/offlineQueue";
import type { PressingQueueSnapshot } from "@/pages/factory/pressing-scanner/usePressingOfflineSync";
import type {
  PressingPayload,
  PressingQueuedScan,
  PressingQueueState,
  PressingServerReceipt,
} from "@/pages/factory/pressing-scanner/pressingOfflineQueue";

const row = (
  barcode: string,
  state: PressingQueueState,
  extra: Partial<PressingQueuedScan> = {}
): PressingQueuedScan => ({
  companyId: 7,
  userId: "p1",
  requestId: "req-" + barcode,
  barcode,
  // The status panel never reads the queued payload.
  payload: {} as PressingPayload,
  createdAt: "2026-11-10T07:00:00.000Z",
  updatedAt: "2026-11-10T07:00:00.000Z",
  state,
  attempts: 0,
  nextAttemptAt: 0,
  ...extra,
});

function snapshot(overrides: Partial<PressingQueueSnapshot> = {}): PressingQueueSnapshot {
  return {
    online: true,
    pending: 1,
    syncing: 0,
    confirmed: 1,
    rejected: 0,
    error: null,
    items: [
      row("WAITING-1", "pending"),
      row("DONE-1", "confirmed", { receipt: { id: 42, weightKg: "45.500" } as PressingServerReceipt }),
    ],
    ...overrides,
  };
}

afterEach(() => cleanup());

describe("Pressing offline queue status", () => {
  it("says waiting scans are not counted and shows the server record once confirmed", () => {
    const retryNow = vi.fn(async () => undefined);
    render(<PressingOfflineQueueStatus snapshot={snapshot()} retryNow={retryNow} />);
    expect(screen.getByText(/Pending scans are not counted/)).toBeInTheDocument();
    expect(screen.getByText("Server record #42 — counted once")).toBeInTheDocument();
    expect(screen.getByText(/45\.500 KG/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry pending/ }));
    expect(retryNow).toHaveBeenCalledTimes(1);
  });

  it("does not offer a retry while offline or with nothing outstanding", () => {
    const { rerender } = render(
      <PressingOfflineQueueStatus snapshot={snapshot({ online: false })} retryNow={vi.fn()} />
    );
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry pending/ })).toBeDisabled();
    rerender(<PressingOfflineQueueStatus snapshot={snapshot({ pending: 0 })} retryNow={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Retry pending/ })).toBeDisabled();
  });

  it("keeps pressing requests out of the general ERP offline queue", () => {
    for (const path of [
      "/api/factory/pressing-machines/confirm",
      "/api/factory/pressing-machines/confirmations/4/void",
      "/api/factory/pressing-machines",
    ]) {
      expect(isSafeToQueue("POST", path), path).toBe(false);
    }
  });
});
