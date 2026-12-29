/** Sack Management: drafting, receiving, discarding and reversing a sack. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../pageHarness";
import { answer, openSack, openSacks, sack, SACK, SACKS } from "./retail-sack-page";

const field = (name: RegExp | string) => screen.getByLabelText(name);

describe("drafting an external sack", () => {
  it("sends what was typed and opens the saved draft", async () => {
    const sacks = [sack({ operationId: 3, sackReference: "OLD-3" })];
    const page = await openSacks(sacks, {
      api: (api) => {
        api.post(SACKS, () => {
          sacks.unshift(sack({ sackReference: "BC-1" }));
          return { operationId: 8 };
        });
      },
    });
    await page.user.click(screen.getByRole("button", { name: "External supplier" }));
    const save = screen.getByRole("button", { name: "Import sack / save draft" });
    expect(save).toBeDisabled();
    await page.user.selectOptions(field("Supplier"), "Atlas Textile");
    await page.user.selectOptions(field("Receiving location"), "Receiving");
    expect(within(field("Receiving location")).queryByRole("option", { name: "Closed shop" })).toBeNull();
    await page.user.type(screen.getByLabelText("Sack barcode / reference"), " BC-1 ");
    await page.user.type(field("Supplier invoice reference"), "INV-9");
    await page.user.type(screen.getByLabelText("Sack item name"), "Summer mix");
    await page.user.type(screen.getByLabelText(/^Total sack cost/), "120.5");
    await page.user.selectOptions(field("Invoice currency"), "EUR");
    expect(save).toBeDisabled();
    await page.user.type(screen.getByLabelText(/^Exchange rate/), "0.92");
    await page.user.click(save);

    expect(await screen.findByText("Summer mix · BC-1 · draft")).toBeInTheDocument();
    expect(page.sent("POST", SACKS)).toEqual([
      {
        sourceType: "external",
        idempotencyKey: expect.stringMatching(/^sack-intake-/),
        supplierId: 2,
        locationId: 5,
        sackReference: "BC-1",
        invoiceReference: "INV-9",
        invoiceDate: "2026-06-15",
        baleType: "Summer mix",
        totalCost: "120.5",
        currency: "EUR",
        exchangeRate: "0.92",
      },
    ]);
    // Supplier and place stay for the next sack; the sack's own details do not.
    expect(field("Supplier")).toHaveValue("2");
    expect(screen.getByLabelText("Sack barcode / reference")).toHaveValue("");
  });

  it("keeps the form when the server refuses", async () => {
    const page = await openSacks([], {
      api: (api) => {
        api.post(SACKS, respond(409, { message: "That barcode is already registered" }));
      },
    });
    await page.user.click(screen.getByRole("button", { name: "External supplier" }));
    await page.user.selectOptions(await screen.findByLabelText("Supplier"), "2");
    await page.user.selectOptions(field("Receiving location"), "5");
    await page.user.type(screen.getByLabelText("Sack barcode / reference"), "BC-1");
    await page.user.type(field("Supplier invoice reference"), "INV-9");
    await page.user.type(screen.getByLabelText("Sack item name"), "Mix");
    await page.user.type(screen.getByLabelText(/^Total sack cost/), "5");
    await page.user.click(screen.getByRole("button", { name: "Import sack / save draft" }));
    expect(await screen.findByText(/That barcode is already registered/)).toBeInTheDocument();
    expect(screen.getByLabelText("Sack barcode / reference")).toHaveValue("BC-1");
  });
});

describe("saved sacks", () => {
  it("requests pending sacks by default and scopes other statuses separately", async () => {
    const page = await openSacks([], {
      api: (api) =>
        api.get(SACKS, ({ query }) => ({
          rows: [sack({ sackReference: query.get("status") || "ALL" })],
          nextOffset: null,
        })),
    });
    await screen.findByRole("button", { name: "pending" });
    await page.user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "draft");
    await screen.findByRole("button", { name: "draft" });
    expect(screen.queryByRole("button", { name: "pending" })).toBeNull();
  });
  it("adds older sacks to the ledger and offers a retry when it cannot be read", async () => {
    let broken = true;
    const page = await openSacks([], {
      api: (api) => {
        api.get(SACKS, ({ query }) => {
          if (broken) return respond(500, { message: "boom" });
          return query.get("offset") === "30"
            ? {
                rows: [sack({ operationId: 9, sackReference: "SECOND", supplierId: 9, locationId: 9 })],
                nextOffset: null,
              }
            : { rows: [sack({ sackReference: "FIRST" })], nextOffset: 30 };
        });
      },
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    broken = false;
    await page.user.click(retry);
    await screen.findByRole("button", { name: "FIRST" });
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    const second = await screen.findByRole("button", { name: "SECOND" });
    // Names the lists no longer hold are shown by number.
    expect(second.closest("tr")).toHaveTextContent("Supplier #9Location #9");
    expect(screen.getByRole("button", { name: "FIRST" })).toBeInTheDocument();
  });

  it("says so when a sack can no longer be opened", async () => {
    const sacks = [sack()];
    const page = await openSacks(sacks);
    const open = await screen.findByRole("button", { name: "EXT-8" });
    sacks.length = 0;
    await page.user.click(open);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reopen this sack/i);
  });
});

describe("receiving", () => {
  it("posts a new payable for an external sack only after confirmation", async () => {
    const sacks = [sack()];
    const page = await openSacks(sacks, {
      api: (api) => {
        api.post(`${SACK}/confirm`, () => {
          sacks[0] = sack({ status: "pending", version: 2, voucherId: 77 });
          return sacks[0];
        });
      },
    });
    await openSack(page);
    const receive = () => screen.findByRole("button", { name: "Confirm pending receipt" });
    await page.user.click(await receive());
    await answer(page, "Confirm pending sack?", "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(await receive());
    await answer(page, "Confirm pending sack?", "Confirm receipt");
    expect(await screen.findByText("Accounting voucher #77")).toBeInTheDocument();
    expect(page.sent("POST", `${SACK}/confirm`)).toEqual([{ expectedVersion: 1, confirmNewPayable: true }]);
  });

  it("books a Factory invoice before delivery, then receives against that voucher", async () => {
    const factorySack = {
      sourceType: "factory",
      receiptKind: "factory",
      factoryCompanyId: 11,
      dispatchId: 44,
      baleId: 10,
    } as const;
    const sacks = [sack(factorySack)];
    const page = await openSacks(sacks, {
      api: (api) => {
        api.get(`${SACK}/factory-review`, {});
        api.post(`${SACK}/confirm`, ({ body }) => {
          const booking = "bookSourcePayable" in (body as object);
          sacks[0] = booking
            ? sack({
                ...factorySack,
                status: "awaiting_receipt",
                version: 2,
                existingPayableVoucherId: 90,
                voucherId: 90,
              })
            : sack({ ...factorySack, status: "pending", version: 3, voucherId: 90 });
          return sacks[0];
        });
      },
    });
    await openSack(page);
    expect(await screen.findByText(/Factory dispatch #44/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Book invoice before delivery" }));
    const prompt = await answer(page, "Book the invoice before delivery?", "Book supplier invoice");
    expect(prompt).toHaveTextContent("Book USD 20.00");
    await page.user.click(await screen.findByRole("button", { name: /voucher #90/ }));
    await answer(page, "Has this Factory sack arrived?", "Receive against voucher");
    expect(await screen.findByText("Summer mix · EXT-8 · pending")).toBeInTheDocument();
    expect(page.sent("POST", `${SACK}/confirm`)).toEqual([
      { expectedVersion: 1, bookSourcePayable: true },
      { expectedVersion: 2, confirmExistingPayable: true, adoptPayableVoucherId: 90 },
    ]);
  });

  it("explains when posting is switched off, and shows a refusal", async () => {
    const page = await openSacks([sack({ confirmationAvailable: false })], {
      api: (api) => {
        api.post(`${SACK}/discard`, respond(409, { message: "Sack changed; reload" }));
      },
    });
    await openSack(page);
    expect(await screen.findByRole("button", { name: "Confirm pending receipt" })).toBeDisabled();
    expect(screen.getByText(/financial confirmation is disabled/i)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Discard draft" }));
    await answer(page, "Discard this intake draft?", "Discard draft");
    expect((await screen.findAllByText(/Sack changed; reload/)).length).toBeGreaterThan(0);
  });

  it("discards a draft at the version on screen", async () => {
    const sacks = [sack({ version: 4 })];
    const page = await openSacks(sacks, {
      api: (api) => {
        api.post(`${SACK}/discard`, () => {
          sacks[0] = sack({ status: "discarded", version: 5 });
          return sacks[0];
        });
      },
    });
    await openSack(page);
    await page.user.click(await screen.findByRole("button", { name: "Discard draft" }));
    await answer(page, "Discard this intake draft?", "Discard draft");
    expect(await screen.findByText("Summer mix · EXT-8 · discarded")).toBeInTheDocument();
    expect(page.sent("POST", `${SACK}/discard`)).toEqual([{ expectedVersion: 4 }]);
    expect(screen.queryByRole("button", { name: "Discard draft" })).toBeNull();
  });
});

describe("reversing", () => {
  it.each([
    {
      status: "pending",
      action: "Reverse pending sack",
      title: "Reverse supplier credit and pending inventory?",
      extra: {},
    },
    {
      status: "submitted",
      action: "Reverse submitted sack",
      title: "Remove this sack from its current locations?",
      extra: { confirmStockRemoval: true },
    },
  ] as const)("reverses a $status sack and keeps its audit trail", async ({ status, action, title, extra }) => {
    const sacks = [sack({ status, version: 6, voucherId: 77, quantity: 12, reclassificationVoucherId: 78 })];
    const page = await openSacks(sacks, {
      api: (api) => {
        api.post(`${SACK}/reverse`, () => {
          sacks[0] = sack({
            status: "reversed",
            reversedFromStatus: status,
            version: 7,
            reversalVoucherId: 80,
            submissionReversalVoucherId: 81,
            offloadReversalVoucherId: 82,
            reversalReason: "Supplier took it back",
          });
          return sacks[0];
        });
      },
    });
    await openSack(page);
    await page.user.click(await screen.findByRole("button", { name: action }));
    const prompt = await answer(page, title, "Reverse receipt");
    expect(prompt).toHaveTextContent("20.00 USD");
    expect(await screen.findByText("Supplier took it back")).toBeInTheDocument();
    expect(screen.getByText(/80/)).toBeInTheDocument();
    expect(screen.queryAllByText(/81/)).toHaveLength(status === "submitted" ? 1 : 0);
    expect(page.sent("POST", `${SACK}/reverse`)).toEqual([
      {
        expectedVersion: 6,
        reason: `Reverse ${status} external sack receipt #8`,
        confirmSupplierCredit: true,
        ...extra,
      },
    ]);
  });

  it("is not available to an Admin, nor when the server cannot reverse", async () => {
    const page = await openSacks([sack({ status: "pending", reversalAvailable: false })]);
    await openSack(page);
    expect(await screen.findByRole("button", { name: "Reverse pending sack" })).toBeDisabled();
    page.unmount();
    const admin = await openSacks([sack({ status: "pending" })], { role: "Admin" });
    await openSack(admin);
    await screen.findByText("Summer mix · EXT-8 · pending");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reverse pending sack" })).toBeNull());
  });
});
