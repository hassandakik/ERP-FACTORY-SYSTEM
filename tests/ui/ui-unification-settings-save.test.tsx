import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExcelAppearanceSettingsTab } from "@/pages/settings/ExcelAppearanceSettingsTab";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({ useApplicationLanguage: () => ({ language: "en" }) }));

let companyId = 1;
let failSave = false;
let resolveSave: (() => void) | undefined;
let holdSave = false;
const saved = () => ({ ...DEFAULT_EXCEL_APPEARANCE_SETTINGS, brandName: `Company ${companyId}` });

beforeEach(() => {
  companyId = 1;
  failSave = false;
  holdSave = false;
  resolveSave = undefined;
  toast.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        if (holdSave)
          await new Promise<void>((resolve) => {
            resolveSave = resolve;
          });
        return {
          ok: !failSave,
          json: async () =>
            failSave
              ? { message: "The server refused this save" }
              : {
                  appearance: {
                    ...JSON.parse(String(init.body)),
                    brandName: JSON.parse(String(init.body)).brandName.trim(),
                  },
                },
        };
      }
      return { ok: true, json: async () => ({ appearance: saved(), companyName: `Company ${companyId}` }) };
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = (id: number) => (
    <QueryClientProvider client={client}>
      <ExcelAppearanceSettingsTab company={{ id, name: `Company ${id}` }} />
    </QueryClientProvider>
  );
  const rendered = render(view(1));
  await screen.findByDisplayValue("Company 1");
  return {
    client,
    ...rendered,
    switchCompany(id: number) {
      companyId = id;
      rendered.rerender(view(id));
    },
  };
}

describe("Excel Appearance section save behavior", () => {
  it("marks edits dirty and discards to saved values without writing", async () => {
    await mount();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Draft" } });
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Brand name")).toHaveValue("Company 1");
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
  });

  it("keeps Restore Defaults distinct from Discard", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Restore default draft" }));
    expect(screen.getByLabelText("Brand name")).toHaveValue(DEFAULT_EXCEL_APPEARANCE_SETTINGS.brandName);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Brand name")).toHaveValue("Company 1");
  });

  it("retains the draft and dirty state after a failed save", async () => {
    await mount();
    failSave = true;
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Unsaved" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(screen.getByLabelText("Brand name")).toHaveValue("Unsaved");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("shows pending, accepts normalized saved values and clears dirty state", async () => {
    await mount();
    holdSave = true;
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "  Saved brand  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByLabelText("Brand name")).toBeDisabled());
    expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled();
    await act(async () => resolveSave?.());
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Brand name")).toHaveValue("Saved brand");
  });

  it("does not overwrite an edited draft on background refresh", async () => {
    const { client } = await mount();
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Keep my draft" } });
    act(() =>
      client.setQueryData(["/api/excel-export/appearance", 1], {
        appearance: { ...saved(), brandName: "Refreshed server value" },
        companyName: "Company 1",
      })
    );
    await waitFor(() => expect(screen.getByLabelText("Brand name")).toHaveValue("Keep my draft"));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Brand name")).toHaveValue("Refreshed server value");
  });

  it("does not carry a draft to another company, including an in-flight save", async () => {
    const view = await mount();
    holdSave = true;
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Company 1 draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(resolveSave).toBeDefined());
    view.switchCompany(2);
    await screen.findByDisplayValue("Company 2");
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    await act(async () => resolveSave?.());
    expect(screen.getByLabelText("Brand name")).toHaveValue("Company 2");
  });

  it("keeps a successful save when an older background GET finishes later", async () => {
    const { client } = await mount();
    let finishGet: ((value: Response) => void) | undefined;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishGet = resolve;
        })
    );
    const refresh = client.refetchQueries({ queryKey: ["/api/excel-export/appearance", 1] });
    await waitFor(() => expect(finishGet).toBeDefined());
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Saved after old GET" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    await act(async () => {
      finishGet?.(new Response(JSON.stringify({ appearance: saved(), companyName: "Company 1" })));
      await refresh;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByLabelText("Brand name")).toHaveValue("Saved after old GET");
    expect(
      client.getQueryData<{ appearance: { brandName: string } }>(["/api/excel-export/appearance", 1])?.appearance
        .brandName
    ).toBe("Saved after old GET");
  });

  it("follows refreshed settings after the user manually reverts the draft", async () => {
    const { client } = await mount();
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Temporary" } });
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Company 1" } });
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    act(() =>
      client.setQueryData(["/api/excel-export/appearance", 1], {
        appearance: { ...saved(), brandName: "Latest server value" },
        companyName: "Company 1",
      })
    );
    await waitFor(() => expect(screen.getByLabelText("Brand name")).toHaveValue("Latest server value"));
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("keeps a company's pending save locked after leaving and returning", async () => {
    const view = await mount();
    holdSave = true;
    fireEvent.change(screen.getByLabelText("Brand name"), { target: { value: "Saved company 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(resolveSave).toBeDefined());
    view.switchCompany(2);
    await screen.findByDisplayValue("Company 2");
    view.switchCompany(1);
    await screen.findByDisplayValue("Company 1");
    expect(screen.getByLabelText("Brand name")).toBeDisabled();
    expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled();
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    await act(async () => resolveSave?.());
    await waitFor(() => expect(screen.getByLabelText("Brand name")).toHaveValue("Saved company 1"));
    expect(screen.getByLabelText("Brand name")).not.toBeDisabled();
  });
});
