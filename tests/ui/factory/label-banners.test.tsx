/** The label banner page: colours and the banner image printed for each. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import LabelBannersSettings from "@/pages/factory/label-banners-settings/LabelBannersSettings";
import { ConfirmHost } from "@/components/ConfirmHost";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { captureDownloads } from "./downloads";

const COLORS = "/api/factory/label-design-colors";
const BANNERS = "/api/factory/label-banners";
const color = (slug: string, extra: object = {}) => ({
  id: slug.length,
  slug,
  label: slug.toUpperCase(),
  colorHex: "#112233",
  sortOrder: 1,
  isDefault: false,
  hasCustom: false,
  lastModified: null,
  ...extra,
});
const ROWS = [color("gold", { isDefault: true }), color("ocean", { hasCustom: true, lastModified: 5 })];
const image = () => new File(["x"], "sea.png", { type: "image/png" });
const open = (options: RenderPageOptions = {}) =>
  renderPage(
    <>
      <LabelBannersSettings />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      ...options,
      api: (api) => {
        api.get(COLORS, ROWS);
        options.api?.(api);
      },
    }
  );
const confirm = async (page: ReturnType<typeof open>, name: string) =>
  page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));

describe("Label banners", () => {
  it("adds a colour with an image", async () => {
    let answer: object = respond(409, { message: "Name is taken" });
    const page = open({ api: (api) => api.post(COLORS, () => answer) });
    (await screen.findByRole("button", { name: "Add Color" })).focus();
    await page.user.keyboard("{Enter}");
    await page.user.type(screen.getByLabelText("Name"), "Sea Blue!");
    expect(screen.getByText("sea-blue")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Dot Color"), { target: { value: "#0000ff" } });
    await page.user.upload(screen.getByLabelText("Banner Image"), image());
    expect(screen.getByTestId("button-add-color-choose-file")).toHaveTextContent("sea.png");
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("button-add-color-choose-file")).toHaveTextContent("Choose image");
    await page.user.click(screen.getByTestId("button-add-color-choose-file"));
    await page.user.upload(screen.getByLabelText("Banner Image"), image());
    await page.user.click(screen.getByTestId("button-add-color-submit"));
    expect(await screen.findByText("Name is taken")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-add-color-submit"));
    expect(await screen.findByText("Color added")).toBeInTheDocument();
    await page.user.click(await screen.findByTestId("card-add-color"));
    expect(screen.getByLabelText("Name")).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("card-add-color")).toBeInTheDocument();
  });

  it("renames a colour and deletes one that was added", async () => {
    let answer: object = respond(500, { message: "Not saved" });
    const page = open({
      api: (api) => api.patch(`${COLORS}/ocean`, () => answer).delete(`${COLORS}/ocean`, () => answer),
    });
    await page.user.click(await screen.findByTestId("button-edit-ocean"));
    await page.user.click(screen.getByTestId("button-cancel-edit-ocean"));
    await page.user.click(screen.getByTestId("button-edit-ocean"));
    fireEvent.change(screen.getByLabelText("Color name"), { target: { value: "Deep" } });
    fireEvent.change(screen.getByLabelText("Color"), { target: { value: "#000000" } });
    await page.user.click(screen.getByTestId("button-save-edit-ocean"));
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-save-edit-ocean"));
    expect(await screen.findByText("Color updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${COLORS}/ocean`).at(-1)).toEqual({ label: "Deep", colorHex: "#000000" });
    expect(screen.queryByTestId("button-delete-gold")).toBeNull();
    answer = respond(409, { message: "Used by products" });
    await page.user.click(await screen.findByTestId("button-delete-ocean"));
    await confirm(page, "Delete");
    expect(await screen.findByText("Used by products")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-delete-ocean"));
    await confirm(page, "Delete");
    expect(await screen.findByText("Color deleted")).toBeInTheDocument();
  });

  it("uploads, downloads and removes a banner image", async () => {
    let answer: object = respond(413, { message: "Too large" });
    const page = open({
      api: (api) => api.post(`${BANNERS}/gold`, () => answer).delete(`${BANNERS}/ocean`, () => answer),
    });
    expect(await screen.findByText("No image uploaded")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-upload-banner-gold"));
    await page.user.upload(screen.getByLabelText("GOLD banner file"), image());
    expect(await screen.findByText("Too large")).toBeInTheDocument();
    answer = {};
    await page.user.upload(screen.getByLabelText("GOLD banner file"), image());
    expect(await screen.findByText("Banner image updated")).toBeInTheDocument();
    fireEvent.error(screen.getByAltText("OCEAN banner"));
    expect(screen.getByAltText("OCEAN banner")).not.toBeVisible();
    answer = respond(500, { message: "Storage down" });
    await waitFor(() => expect(screen.getByTestId("button-revert-banner-ocean")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-revert-banner-ocean"));
    await confirm(page, "Remove image");
    expect(await screen.findByText("Storage down")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-revert-banner-ocean"));
    await confirm(page, "Remove image");
    expect(await screen.findByText("Banner image removed")).toBeInTheDocument();
  });

  it("says when a banner cannot be downloaded", async () => {
    const saved = captureDownloads();
    const page = open();
    await page.user.click(await screen.findByTestId("button-download-banner-ocean"));
    expect(await screen.findByText("Banner download failed")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("offers a retry when the colours could not be loaded", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(COLORS, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(screen.queryByTestId("card-add-color")).toBeNull();
    answer = respond(200, ROWS);
    await page.user.click(retry);
    expect(await screen.findByTestId("card-banner-gold")).toBeInTheDocument();
  });
});
