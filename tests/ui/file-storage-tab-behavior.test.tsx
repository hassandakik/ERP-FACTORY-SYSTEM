import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { FileStorageTab } from "@/pages/settings/FileStorageTab";
import { parseCsvPreviewRows } from "@/pages/settings/useFilePreview";
import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

const folders = [
  { id: 3, name: "Contracts", companyId: 1, createdAt: "2026-01-01" },
  { id: 4, name: "Archive", companyId: 1, createdAt: "2026-01-01" },
];
const file = {
  id: 9,
  folderId: 3,
  fileName: "lease.pdf",
  displayName: "Lease 2026",
  fileType: "application/pdf",
  fileSize: 2048,
  description: null,
  uploadedBy: null,
  uploadedAt: "2026-02-01T00:00:00.000Z",
};

function renderTab() {
  const api = installFakeApi();
  api.get("/api/file-folders", folders);
  api.get("/api/files", [file]);
  api.patch("/api/files/:id", { ok: true });
  api.delete("/api/file-folders/:id", { ok: true });
  renderWithProviders(
    <DateFormatProvider>
      <FileStorageTab />
    </DateFormatProvider>
  );
  return api;
}

describe("Settings file storage", () => {
  it("renames a file from its row through the file dialogs", async () => {
    const api = renderTab();
    fireEvent.click(await screen.findByTestId("button-folder-3"));
    fireEvent.click(await screen.findByTestId("button-rename-file-9"));

    const input = screen.getByTestId("input-rename-file");
    expect(input).toHaveValue("Lease 2026");
    fireEvent.change(input, { target: { value: "Lease renewed" } });
    fireEvent.click(screen.getByTestId("button-rename-file-confirm"));

    await waitFor(() => expect(api.callsTo("PATCH", "/api/files/9")).toHaveLength(1));
    expect(api.callsTo("PATCH", "/api/files/9")[0].body).toEqual({ displayName: "Lease renewed" });
  });

  it("moves a file with its current folder preselected", async () => {
    const api = renderTab();
    fireEvent.click(await screen.findByTestId("button-folder-3"));
    fireEvent.click(await screen.findByTestId("button-move-file-9"));
    fireEvent.click(screen.getByTestId("button-move-file-confirm"));

    await waitFor(() => expect(api.callsTo("PATCH", "/api/files/9")).toHaveLength(1));
    expect(api.callsTo("PATCH", "/api/files/9")[0].body).toEqual({ folderId: 3 });
  });

  it("returns to Unfiled after deleting the selected folder", async () => {
    const api = renderTab();
    fireEvent.click(await screen.findByTestId("button-folder-4"));
    expect(await screen.findByText("Archive", { selector: "div" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-delete-folder-4"));
    fireEvent.click(await screen.findByTestId("button-confirm-delete-folder"));

    await waitFor(() => expect(api.callsTo("DELETE", "/api/file-folders/4")).toHaveLength(1));
    expect(await screen.findByText("Unfiled", { selector: "div" })).toBeInTheDocument();
  });

  it("parses quoted CSV cells for the preview", () => {
    expect(parseCsvPreviewRows('a,"b,c",d\n\n1,2,3')).toEqual([
      ["a", "b,c", "d"],
      ["1", "2", "3"],
    ]);
  });
});
