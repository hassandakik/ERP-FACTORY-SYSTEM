import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentsModal } from "@/pages/factory/factoryshippingcontainers/components/DocumentsModal";
import type { ShippingDocument } from "@/pages/factory/factoryshippingcontainers/types";
import { renderWithProviders } from "./helpers";

const mocks = vi.hoisted(() => ({
  downloadBlob: vi.fn(),
  toast: vi.fn(),
  canChange: false,
}));

vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({
    allowed: mocks.canChange,
    isCreateOnly: false,
    reason: null,
    canCreate: () => mocks.canChange,
  }),
}));

const doc: ShippingDocument = {
  id: 7,
  scrId: 1,
  displayName: "Packing list",
  fileName: "generated.pdf",
  originalName: "Packing list 77.pdf",
  fileUrl: "/api/factory/shipping-container-docs/generated.pdf",
  fileType: "application/pdf",
  fileSize: 9,
  uploadedBy: "Test user",
  uploadedAt: "2026-11-26T00:00:00Z",
};

function openDocuments(fileResponse: () => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === doc.fileUrl) return fileResponse();
    return new Response(JSON.stringify([doc, { ...doc, id: 8, isGhost: true }]), {
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  renderWithProviders(<DocumentsModal open rowId={1} invoiceNumber="INV-1" onClose={vi.fn()} />);
  return fetchMock;
}

beforeEach(() => {
  mocks.canChange = false;
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Shipping documents download", () => {
  it("downloads the stored bytes under the original name without granting edit permissions", async () => {
    const fetchMock = openDocuments(
      () => new Response("%PDF-test", { headers: { "Content-Type": "application/pdf" } })
    );
    const button = await screen.findByTestId("button-download-doc-7");
    expect(screen.getByTestId("button-view-doc-7")).toBeTruthy();
    expect(screen.queryByTestId("button-remove-doc-7")).toBeNull();
    expect(screen.queryByTestId("button-download-doc-8")).toBeNull();

    fireEvent.click(button);
    await waitFor(() => {
      expect(mocks.downloadBlob).toHaveBeenCalledWith(
        expect.objectContaining({ size: 9, type: "application/pdf" }),
        doc.originalName
      );
    });
    expect(fetchMock).toHaveBeenCalledWith(doc.fileUrl, expect.objectContaining({ credentials: "include" }));
  });

  it("retains delete and download actions for users who can edit records", async () => {
    mocks.canChange = true;
    openDocuments(() => new Response("%PDF-test"));
    expect(await screen.findByTestId("button-download-doc-7")).toBeTruthy();
    expect(screen.getByTestId("button-remove-doc-7")).toBeTruthy();
    expect(screen.queryByTestId("button-download-doc-8")).toBeNull();
  });

  it("reports an unavailable file without saving an error response", async () => {
    openDocuments(
      () =>
        new Response(JSON.stringify({ message: "File not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        })
    );
    fireEvent.click(await screen.findByTestId("button-download-doc-7"));
    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Could not download file", description: "File not found" })
      );
    });
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
  });
});
