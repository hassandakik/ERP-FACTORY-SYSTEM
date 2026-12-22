/** Tenant-scoped Factory label metadata and image writes over the authenticated HTTP stack. */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const COLORS = "/api/factory/label-design-colors";
const BANNERS = "/api/factory/label-banners";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
// Same image with one trailing byte, so a replacement is distinguishable.
const PNG_REPLACEMENT = Buffer.concat([PNG, Buffer.from([0])]);

const slugOf = (w: FactoryWorld, suffix: string) => `${w.tag.toLowerCase()}-${suffix}`;

async function create(w: FactoryWorld, fields: Record<string, string>, image?: { buffer: Buffer; type: string }) {
  const req = w.agent.post(COLORS);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  if (image) req.attach("image", image.buffer, { filename: "banner", contentType: image.type });
  return req;
}

describe("label design colours", () => {
  it("creates colours with derived or overridden slugs and the next sort order", async () => {
    await withFactoryWorld(async (w) => {
      const label = `--${w.tag} Sky  Blue!!--`;
      const derived = await create(w, { label, colorHex: "#3399ff" });
      expect(derived.status).toBe(200);
      expect(derived.body).toMatchObject({
        slug: `${w.tag.toLowerCase()}-sky-blue`,
        label,
        colorHex: "#3399ff",
        isDefault: false,
        hasCustom: false,
        lastModified: null,
      });
      expect(derived.body.imageData).toBeUndefined();

      const withImage = await create(
        w,
        { label: "Override", colorHex: "#000", slug: ` ${slugOf(w, "OVR")} ` },
        { buffer: PNG, type: "image/png" }
      );
      expect(withImage.status).toBe(200);
      expect(withImage.body).toMatchObject({ slug: slugOf(w, "ovr"), hasCustom: true });
      expect(typeof withImage.body.lastModified).toBe("number");
      expect(withImage.body.sortOrder).toBe(derived.body.sortOrder + 1);

      const list = await w.agent.get(COLORS);
      expect(list.status).toBe(200);
      const created = list.body.find((row: { slug: string }) => row.slug === slugOf(w, "ovr"));
      expect(created).toMatchObject({ hasCustom: true });
      expect(created.imageData).toBeUndefined();
      const legacy = await w.agent.get(BANNERS);
      expect(legacy.body).toContainEqual({
        slot: slugOf(w, "ovr"),
        hasCustom: true,
        lastModified: created.lastModified,
      });
    });
  });

  it("refuses missing fields, bad slugs, duplicates and non-image uploads", async () => {
    await withFactoryWorld(async (w) => {
      expect((await create(w, { label: "No colour" })).body).toEqual({ message: "label and colorHex are required" });
      const badSlug = await create(w, { label: "x", colorHex: "#fff", slug: "-bad slug" });
      expect(badSlug.status).toBe(400);
      expect(badSlug.body.message).toMatch(/Invalid slug/);
      const emptyDerived = await create(w, { label: "!!!", colorHex: "#fff" });
      expect(emptyDerived.status).toBe(400);
      const wrongType = await create(
        w,
        { label: "Gif", colorHex: "#fff" },
        { buffer: Buffer.from("GIF89a"), type: "image/gif" }
      );
      expect(wrongType.status).toBe(400);
      expect(wrongType.body.message).toBe("Only JPG, PNG or WEBP images are allowed");

      const slug = slugOf(w, "dup");
      expect((await create(w, { label: "One", colorHex: "#111", slug })).status).toBe(200);
      const duplicate = await create(w, { label: "Two", colorHex: "#222", slug });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.message).toBe(`A color with slug "${slug}" already exists`);
      const [count] = await w.q<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM factory_label_design_colors WHERE slug = $1`,
        [slug]
      );
      expect(count.count).toBe(1);
    });
  });

  it("patches label and colour, refusing empty and unknown updates", async () => {
    await withFactoryWorld(async (w) => {
      const slug = slugOf(w, "patch");
      await create(w, { label: "Before", colorHex: "#111", slug });
      expect((await w.agent.patch(`${COLORS}/${slug}`).send({})).body).toEqual({ message: "Nothing to update" });
      const label = await w.agent.patch(`${COLORS}/${slug}`).send({ label: "After" });
      expect(label.body).toMatchObject({ label: "After", colorHex: "#111", hasCustom: false });
      const hex = await w.agent.patch(`${COLORS}/${slug}`).send({ colorHex: "#999" });
      expect(hex.body).toMatchObject({ label: "After", colorHex: "#999" });
      const missing = await w.agent.patch(`${COLORS}/${slugOf(w, "none")}`).send({ label: "x" });
      expect(missing.status).toBe(404);
    });
  });

  it("deletes custom colours but never built-ins", async () => {
    await withFactoryWorld(async (w) => {
      const slug = slugOf(w, "del");
      await create(w, { label: "Gone", colorHex: "#111", slug });
      expect((await w.agent.delete(`${COLORS}/${slug}`)).body).toEqual({ ok: true });
      expect((await w.agent.delete(`${COLORS}/${slug}`)).status).toBe(404);

      const builtIn = slugOf(w, "builtin");
      await w.q(
        `INSERT INTO factory_label_design_colors (slug, label, color_hex, sort_order, is_default, company_id) VALUES ($1, 'Built in', '#000', 0, TRUE, $2)`,
        [builtIn, w.companyId]
      );
      const refused = await w.agent.delete(`${COLORS}/${builtIn}`);
      expect(refused.status).toBe(400);
      expect(refused.body.message).toBe("Built-in colors cannot be deleted");
      expect(await w.q(`SELECT 1 FROM factory_label_design_colors WHERE slug = $1`, [builtIn])).toHaveLength(1);
    });
  });

  it("refuses every write from POS, Manager, Owner and Staff and changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      const slug = slugOf(w, "locked");
      await create(w, { label: "Locked", colorHex: "#111", slug }, { buffer: PNG, type: "image/png" });
      const before = await w.q(
        `SELECT slug, label, color_hex, image_data, image_updated_at FROM factory_label_design_colors ORDER BY slug`
      );
      for (const role of ["POS", "Manager", "Owner", "Staff"]) {
        const other = await w.agentFor(role);
        const created = await other
          .post(COLORS)
          .field("label", `Nope ${role}`)
          .field("colorHex", "#fff")
          .field("slug", slugOf(w, `nope-${role.toLowerCase()}`));
        expect(created.status, `${role} create`).toBe(403);
        expect((await other.patch(`${COLORS}/${slug}`).send({ label: "Changed" })).status, `${role} patch`).toBe(403);
        expect((await other.delete(`${COLORS}/${slug}`)).status, `${role} delete`).toBe(403);
        const upload = await other
          .post(`${BANNERS}/${slug}`)
          .attach("image", PNG, { filename: "a.png", contentType: "image/png" });
        expect(upload.status, `${role} upload`).toBe(403);
        expect((await other.delete(`${BANNERS}/${slug}`)).status, `${role} revert`).toBe(403);
        if (role !== "POS") {
          const colours = await other.get(COLORS);
          expect(colours.status, `${role} read`).toBe(200);
          expect(colours.body).toContainEqual(expect.objectContaining({ slug, label: "Locked", hasCustom: true }));
          const banners = await other.get(BANNERS);
          expect(banners.status, `${role} legacy read`).toBe(200);
          expect(banners.body).toContainEqual(expect.objectContaining({ slot: slug, hasCustom: true }));
        }
      }
      expect(
        await w.q(
          `SELECT slug, label, color_hex, image_data, image_updated_at FROM factory_label_design_colors ORDER BY slug`
        )
      ).toEqual(before);
    });
  });

  it("lets Developer create, edit, replace the image of, revert and delete a colour", async () => {
    await withFactoryWorld(async (w) => {
      const developer = await w.agentFor("Developer");
      const slug = slugOf(w, "dev");
      const created = await developer.post(COLORS).field("label", "Dev").field("colorHex", "#111").field("slug", slug);
      expect(created.status).toBe(200);
      const patched = await developer.patch(`${COLORS}/${slug}`).send({ colorHex: "#222" });
      expect(patched.body).toMatchObject({ slug, colorHex: "#222" });
      const uploaded = await developer
        .post(`${BANNERS}/${slug}`)
        .attach("image", PNG, { filename: "a.png", contentType: "image/png" });
      expect(uploaded.body).toMatchObject({ slot: slug, hasCustom: true });
      expect((await developer.delete(`${BANNERS}/${slug}`)).body).toMatchObject({ slot: slug, hasCustom: false });
      expect((await developer.delete(`${COLORS}/${slug}`)).body).toEqual({ ok: true });
      expect(await w.q(`SELECT 1 FROM factory_label_design_colors WHERE slug = $1`, [slug])).toHaveLength(0);
    });
  });
});

it("isolates same-slug artwork, color names and edits when one admin switches factories", async () => {
  await withFactoryWorld(async (w) => {
    const otherId = await w.one(
      `INSERT INTO companies (code, name, company_type) VALUES ($1, 'Second Factory', 'factory') RETURNING id`,
      [`${w.tag}-second`]
    );
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1,$2,'Admin')`, [w.userId, otherId]);
    const upload = (image: Buffer) =>
      w.agent.post(`${BANNERS}/purple`).attach("image", image, { filename: "a.png", contentType: "image/png" });
    expect((await upload(PNG)).status).toBe(200);
    expect((await w.agent.patch(`${COLORS}/purple`).send({ label: "First Factory purple" })).status).toBe(200);
    const url = "/labels/hmd-purple.jpg";
    expect((await w.agent.get(url).query({ c: w.companyId })).body).toEqual(PNG);
    expect((await w.agent.post("/api/auth/set-company").send({ companyId: otherId })).status).toBe(200);
    expect((await w.agent.get(url).query({ c: w.companyId })).status).toBe(404);
    expect((await w.agent.get(url)).status).toBe(404);
    const fresh = await w.agent.get(COLORS);
    expect(fresh.body).toContainEqual(
      expect.objectContaining({ slug: "purple", label: "Purple (#1)", hasCustom: false })
    );
    const replacement = Buffer.concat([PNG, Buffer.from("second")]);
    expect((await upload(replacement)).status).toBe(200);
    expect((await w.agent.get(url).query({ c: otherId })).body).toEqual(replacement);
    expect((await w.agent.post("/api/auth/set-company").send({ companyId: w.companyId })).status).toBe(200);
    expect((await w.agent.get(url).query({ c: w.companyId })).body).toEqual(PNG);
  });
});

describe("label banner images", () => {
  it("uploads, serves and clears a database-only banner", async () => {
    await withFactoryWorld(async (w) => {
      const slug = slugOf(w, "img");
      await create(w, { label: "Image", colorHex: "#123", slug });

      const noFile = await w.agent.post(`${BANNERS}/${slug}`);
      expect(noFile.body).toEqual({ message: "No image uploaded" });
      const badSlug = await w.agent
        .post(`${BANNERS}/Bad_Slug`)
        .attach("image", PNG, { filename: "a.png", contentType: "image/png" });
      // The route's params schema refuses a slug outside [a-z0-9-].
      expect(badSlug.status).toBe(400);
      const wrongType = await w.agent
        .post(`${BANNERS}/${slug}`)
        .attach("image", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" });
      expect(wrongType.status).toBe(400);
      const missing = await w.agent
        .post(`${BANNERS}/${slugOf(w, "missing")}`)
        .attach("image", PNG, { filename: "a.png", contentType: "image/png" });
      expect(missing.status).toBe(404);

      const uploaded = await w.agent
        .post(`${BANNERS}/${slug}`)
        .attach("image", PNG, { filename: "a.png", contentType: "image/png" });
      expect(uploaded.status).toBe(200);
      expect(uploaded.body).toMatchObject({ slot: slug, hasCustom: true });

      const pinned = await w.agent.get(`/labels/hmd-${slug}.jpg`).query({ t: uploaded.body.lastModified });
      expect(pinned.status).toBe(200);
      expect(pinned.headers["content-type"]).toBe("image/png");
      // The browser may keep the artwork but must check with the server before each use.
      expect(pinned.headers["cache-control"]).toBe("private, no-cache");
      expect(pinned.headers.etag).toMatch(/^"banner-\d+-[a-z0-9-]+-\d+"$/);
      expect(Buffer.compare(pinned.body as Buffer, PNG)).toBe(0);
      const loose = await w.agent.get(`/labels/hmd-${slug}.jpg`);
      expect(loose.headers["cache-control"]).toBe("private, no-cache");
      expect(loose.headers.etag).toBe(pinned.headers.etag);

      // An unchanged banner is confirmed without sending the image again.
      const unchanged = await w.agent.get(`/labels/hmd-${slug}.jpg`).set("If-None-Match", pinned.headers.etag);
      expect(unchanged.status).toBe(304);
      expect(unchanged.headers.etag).toBe(pinned.headers.etag);
      expect(unchanged.text ?? "").toBe("");

      // A replaced banner is sent in full even to a browser holding the old copy.
      await new Promise((resolve) => setTimeout(resolve, 5));
      const replaced = await w.agent
        .post(`${BANNERS}/${slug}`)
        .attach("image", PNG_REPLACEMENT, { filename: "b.png", contentType: "image/png" });
      expect(replaced.status).toBe(200);
      const afterReplace = await w.agent.get(`/labels/hmd-${slug}.jpg`).set("If-None-Match", pinned.headers.etag);
      expect(afterReplace.status).toBe(200);
      expect(afterReplace.headers.etag).not.toBe(pinned.headers.etag);
      expect(Buffer.compare(afterReplace.body as Buffer, PNG_REPLACEMENT)).toBe(0);

      const reverted = await w.agent.delete(`${BANNERS}/${slug}`);
      expect(reverted.body).toEqual({ slot: slug, hasCustom: false, lastModified: null });
      const [row] = await w.q(`SELECT image_data FROM factory_label_design_colors WHERE slug = $1`, [slug]);
      expect(row.image_data).toBeNull();
      expect((await w.agent.get(`/labels/hmd-${slug}.jpg`)).status).toBe(404);
      // A removed banner is not confirmed to a browser that still holds a copy.
      const afterRemoval = await w.agent.get(`/labels/hmd-${slug}.jpg`).set("If-None-Match", pinned.headers.etag);
      expect(afterRemoval.status).toBe(404);
      expect(afterRemoval.headers["cache-control"]).toBe("no-store");
    });
  });

  it("returns 404 for unknown, plain and malformed images", async () => {
    await withFactoryWorld(async (w) => {
      const plain = slugOf(w, "plain");
      await w.q(
        `INSERT INTO factory_label_design_colors (slug, label, color_hex, sort_order, image_data, company_id) VALUES ($1, 'Plain', '#000', 0, 'not-a-data-url', $2)`,
        [plain, w.companyId]
      );
      for (const path of [
        `/labels/hmd-${plain}.jpg`,
        `/labels/hmd-${slugOf(w, "unknown")}.jpg`,
        "/labels/hmd-UPPER.jpg",
      ]) {
        const res = await w.agent.get(path);
        expect(res.status).toBe(404);
        expect(res.headers["cache-control"]).toBe("no-store");
      }
    });
  });
});
