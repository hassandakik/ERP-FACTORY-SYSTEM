import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { classifyChatIntent, buildActionSystemPrompt } from "../server/chat/promptsClassifyChatIntent";
import { extractFromJson, formatEtaDate } from "../server/lib/maerskDirectParsing";
import { buildConsolidationEliminations } from "../server/services/accounting/group-consolidation/buildConsolidationEliminations";

describe("reading a carrier's tracking answer", () => {
  const event = (event_time: string | null, activity: string | null, type = "ACTUAL", over: object = {}) => ({
    event_time,
    activity,
    event_time_type: type,
    ...over,
  });
  const box = (locations: object[], over: object = {}) => ({ containers: [{ locations, ...over }] });

  it("lists events newest first with undated ones last, and names vessel and voyage", () => {
    const result = extractFromJson(
      box([
        {
          city: "Shanghai",
          country: "CN",
          events: [
            event(null, "Booked"),
            event("2026-01-02", "Loaded", "ACTUAL", { vessel_name: "Alpha", voyage_num: "7W" }),
          ],
        },
        {
          terminal: "T1",
          city: "Lagos",
          events: [event("2026-02-01", "Arrived"), event(null, "Planned", "EXPECTED"), event("2026-02-02", null)],
        },
      ])
    );
    expect(result.synergy).toBe(true);
    expect(result.events.map((row) => row.status)).toEqual([null, "Arrived", "Loaded", "Booked", "Planned"]);
    expect(result.events[2]).toMatchObject({ location: "Shanghai, CN", description: "Loaded via Alpha 7W" });
    expect(result).toMatchObject({ latestStatus: "Arrived", eta: null });
  });

  it("takes the arrival at the last stop as the ETA, before any other expected event there", () => {
    const stops = (events: object[]) => box([{ events: [event("2026-01-01", "Discharge", "EXPECTED")] }, { events }]);
    const eta = (events: object[]) => extractFromJson(stops(events)).eta;
    expect(
      eta([event("2099-03-01", "Gate out", "EXPECTED"), event("2099-02-01T22:00:00-05:00", "Discharged", "EXPECTED")])
    ).toBe("2099-02-01");
    expect(
      eta([
        event("2020-01-01", "Gate out", "EXPECTED"),
        event("2099-05-02", "Rail", "EXPECTED"),
        event("2099-05-01", null, "EXPECTED"),
      ])
    ).toBe("2099-05-01");
    expect(eta([event("2020-02-01", "Gate out", "EXPECTED"), event("2020-01-01", "Rail", "EXPECTED")])).toBe(
      "2020-01-01"
    );
    expect(eta([event("2099-01-01", "Arrived"), event(null, "Arrival", "EXPECTED")])).toBeNull();
    expect(extractFromJson(box([{ events: [] }], { eta: "2026-04-05T00:00:00Z", status: "On water" }))).toMatchObject({
      eta: "2026-04-05",
      latestStatus: "On water",
    });
  });

  it("picks the requested container and falls back to the first", () => {
    const list = [
      { containerNo: "AAAA 1111111", eta: "2026-01-01" },
      { number: "bbbb2222222", eta: "2026-02-02" },
    ];
    const eta = (want?: string) => extractFromJson({ shipment: { containers: list } }, want).eta;
    expect([eta("BBBB 2222222"), eta("CCCC3333333"), eta()]).toEqual(["2026-02-02", "2026-01-01", "2026-01-01"]);
  });

  it.each([
    [
      "the flagged destination call",
      {
        data: {
          containers: [
            { portCalls: [{ eta: "2026-01-01" }, { isDestination: "true", eta: "2026-03-01" }, { eta: "2026-02-01" }] },
          ],
        },
      },
      "2026-03-01",
    ],
    [
      "the last call of the box",
      { trackingData: { containers: [{ portCalls: [{ eta: "2026-01-01" }, { estimatedArrival: "2026-02-01" }] }] } },
      "2026-02-01",
    ],
    [
      "a call beside the containers",
      { portCalls: [{ eta: "2026-01-01" }, { isDestination: true, eta: "2026-04-01" }] },
      "2026-04-01",
    ],
    [
      "the last call beside the containers",
      { portCalls: [{ eta: "2026-01-01" }, { eta: "2026-05-01" }] },
      "2026-05-01",
    ],
    ["the discharge port", { portOfDischarge: { estimatedArrival: "May 10, 2026" } }, "2026-05-10"],
    ["nothing", { containers: [{ locations: [] }] }, null],
  ])("reads the generic ETA from %s", (_label, body, eta) => {
    expect(extractFromJson(body)).toMatchObject({ eta, synergy: false, latestStatus: null });
  });

  it("orders generic events, drops empty ones and survives answers that are not objects", () => {
    const { events } = extractFromJson({
      milestones: [
        { status: "Later" },
        { date: "2026-01-01", status: "A" },
        {},
        { date: "2026-02-01", status: "B" },
        { status: "Also" },
      ],
    });
    expect(events.map((row) => row.status)).toEqual(["B", "A", expect.any(String), expect.any(String)]);
    expect(extractFromJson("text")).toEqual({ events: [], eta: null, latestStatus: null, synergy: false });
    expect([formatEtaDate(null), formatEtaDate(" "), formatEtaDate("soon")]).toEqual([null, null, null]);
  });
});

describe("what a chat message asks for", () => {
  it.each([
    ["edit server/chat/intent.ts and add a case", "code_edit"],
    ["explain what does server/index.ts do", "code_read"],
    ["grep for the middleware", "code_read"],
    ["add a discount field to the voucher form", "code_edit"],
    ["we produced 40 bales today", "create_stock_adjustment"],
    ["create a new stock item", "create_stock_item"],
    ["transfer stock from Kitwe to Lusaka", "create_stock_transfer"],
    ["transfer it from Kitwe to Lusaka", "create_stock_transfer"],
    ["what should we move", "create_stock_transfer"],
    ["when did we pay the landlord", "search_voucher"],
    ["what is the balance of cash", "account_query"],
    ["change the price of shirts", "price_update"],
    ["pay $500 to Ali", "create_voucher"],
    ["download the excel template", "excel_import"],
    ["how are we doing this month", "business_summary"],
    ["best sellers and profit", "sales_query"],
    ["how much stock do we hold", "inventory_query"],
    ["which vendor is late", "supplier_query"],
    ["which client owes us", "customer_query"],
    ["good morning", "general_knowledge"],
    ["write a script for me", "general_knowledge"],
    ["breaking news please", "general_knowledge"],
    ["who was Napoleon", "general_knowledge"],
    ["our factory payroll", "general"],
    ["ok thanks", "general"],
  ])("reads %s as %s", (message, intent) => {
    expect(classifyChatIntent(message)).toBe(intent);
  });

  it("names the page and the prepared draft in the action prompt", () => {
    const prompt = buildActionSystemPrompt("create_voucher", { currentRoute: "/vouchers" });
    expect(prompt).toContain("The user is on page: /vouchers.");
    expect(prompt).toContain("voucher draft");
    expect(buildActionSystemPrompt("general")).toContain("as helpfully and concisely as possible");
  });
});

describe("eliminating balances between two group companies", () => {
  type Input = Parameters<typeof buildConsolidationEliminations>[0];
  type Pair = Input["paired"]["pairs"][number];
  type Row = Input["rows"][number];
  const account = (companyId: number, accountId: number, balance: string, over: object = {}) => ({
    companyId,
    accountId,
    balance,
    ...over,
  });

  function run(
    pair: Partial<Omit<Pair, "accounts">> & { accounts: object[] },
    change: Partial<Row> = {},
    missing?: number
  ) {
    const base = {
      companyIds: [1, 2],
      companyNames: ["One", "Two"],
      status: "matched",
      eliminated: 100,
      receivables: 100,
      payables: 100,
      difference: 0,
      ...pair,
    };
    const rows: Row[] = JSON.parse(
      JSON.stringify(
        base.accounts
          .filter((entry) => !("accountId" in entry) || entry.accountId !== missing)
          .map((entry) => ({
            accountKind: "ledger",
            bookedUsd: "balance" in entry ? entry.balance : "0",
            financialClass: "asset",
            ...entry,
            ...change,
          }))
      )
    );
    const key = (row: Row) =>
      row.accountKind === "supplier"
        ? `${row.companyId}:supplier:${row.accountId}`
        : `${row.companyId}:${row.accountId}`;
    const paired: Input["paired"] = JSON.parse(JSON.stringify({ pairs: [base] }));
    const result = buildConsolidationEliminations({
      paired,
      rows,
      balanceByKey: new Map(rows.map((row) => [key(row), row])),
    });
    return { ...result, rows };
  }

  it("matches several accounts on both sides and leaves the books alone", () => {
    const { pairs, blocked, retained, rows } = run({
      accounts: [account(1, 12, "40"), account(1, 11, "60"), account(2, 22, "-70"), account(2, 21, "-30")],
    });
    expect(blocked).toBe(0);
    expect(pairs).toMatchObject([{ appliedUsd: "100.00", reason: null }]);
    expect(retained.map((row) => [row.creditAccountId, row.debitAccountId, row.amountUsd])).toEqual([
      [11, 21, "30.00"],
      [11, 22, "30.00"],
      [12, 22, "40.00"],
    ]);
    expect(rows.map((row) => row.adjustedUsd)).toEqual(["0.00", "0.00", "0.00", "0.00"]);
    expect(rows[0].bookedUsd).toBe("40");
    expect(retained.reduce((sum, row) => sum.plus(row.amountUsd), new Decimal(0)).toFixed(2)).toBe("100.00");
  });

  it("keeps ledger and supplier accounts apart in an exact pair", () => {
    const { retained } = run({
      exactPairKey: "x",
      exactPairKind: "supplier",
      accounts: [account(1, 5, "100"), account(2, 5, "-100", { accountKind: "supplier" })],
    });
    expect(retained).toMatchObject([
      {
        exactPairKey: "x",
        debitAccountKind: "supplier",
        creditAccountKind: "ledger",
        narrative: expect.stringContaining(
          "Dr intercompany payable 2/supplier/5, Cr intercompany receivable 1/ledger/5"
        ),
      },
    ]);
  });

  const two = [account(1, 11, "100"), account(2, 21, "-100")];
  it.each<[string, Parameters<typeof run>, string | null, number]>([
    [
      "three companies",
      [{ accounts: two, companyIds: [1, 2, 3] }],
      "Unpaired or multi-company account relationships cannot be safely journal-matched",
      1,
    ],
    [
      "nothing to match",
      [{ accounts: two, eliminated: 0, status: "unpaired" }],
      "No opposite-side receivable/payable amount to eliminate",
      0,
    ],
    ["an already matched zero", [{ accounts: two, eliminated: 0 }], null, 0],
    ["an unknown account", [{ accounts: two }, {}, 21], "Paired account is not a resolvable ledger financial row", 1],
    [
      "an unknown exact account",
      [{ accounts: two, exactPairKey: "x" }, {}, 21],
      "Paired account is not a resolvable canonical financial row",
      1,
    ],
    [
      "an unclassified account",
      [{ accounts: two }, { financialClass: "unknown" }],
      "Paired account is not a resolvable ledger financial row",
      1,
    ],
    [
      "another booked amount",
      [{ accounts: two }, { bookedUsd: "90" }],
      "Group linked-account balance disagrees with the canonical trial balance",
      1,
    ],
    [
      "both sides in one company",
      [{ accounts: [...two, account(1, 12, "-5")] }],
      "Mixed receivable and payable sides within one company require document-level attribution",
      1,
    ],
    [
      "more than the accounts hold",
      [{ accounts: two, eliminated: 150 }],
      "Cannot fully map paired elimination into distinct company ledger lines",
      1,
    ],
  ])("explains %s and claims no journal", (_label, args, reason, blockedCount) => {
    const { pairs, blocked, retained, rows } = run(...args);
    expect(pairs).toMatchObject([{ reason, appliedUsd: "0.00" }]);
    expect(blocked).toBe(blockedCount);
    expect(retained).toEqual([]);
    expect(rows.every((row) => row.eliminationUsd === "0.00")).toBe(true);
  });
});
