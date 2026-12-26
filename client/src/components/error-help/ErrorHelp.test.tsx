import { act, fireEvent, render, screen } from "@testing-library/react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Toaster } from "@/components/ui/toaster";
import arabic from "@/i18n/catalog/error-help.ar.json";
import english from "@/i18n/catalog/error-help.en.json";
import french from "@/i18n/catalog/error-help.fr.json";
import { clearAllToasts, toast } from "@/hooks/use-toast";
import { describeError } from "@/lib/error-help/describeError";
import { errorTopic } from "@/lib/error-help/errorTopics";
import {
  clearRecentApiErrors,
  errorWorkspace,
  findApiError,
  getRecentApiErrors,
  rememberApiError,
  rememberRefusedResponse,
  submittedFacts,
} from "@/lib/error-help/recentApiErrors";

const TAKEN = "Bale B-1001 is already in loading #442 (LOADING). Remove it from that order first.";

const refuse = (body: unknown, status = 400, sent: unknown = {}) =>
  rememberApiError(new Response(JSON.stringify(body), { status, headers: { "X-Request-Id": "req-9" } }), {
    method: "POST",
    path: "/api/factory/customer-orders/5/bales",
    body: JSON.stringify(sent),
  });

afterEach(() => {
  act(() => {
    clearAllToasts();
    clearRecentApiErrors();
  });
  window.history.replaceState(null, "", "/");
});

describe("the i on a red pop-up", () => {
  it("names the bale and the order, explains the fix and links to the order", async () => {
    window.history.replaceState(null, "", "/factory/sales/loading/new");
    render(<Toaster />);
    await act(async () => {
      await refuse({
        message: TAKEN,
        facts: [
          { key: "bale", value: "B-1001" },
          { key: "order", value: "442" },
          { key: "status", value: "LOADING" },
        ],
      });
      toast({ title: "Scan failed", description: TAKEN, variant: "destructive" });
    });
    fireEvent.click(screen.getByTestId("button-toast-error-help"));
    const panel = await screen.findByTestId("error-help-panel");
    expect(panel).toHaveTextContent("B-1001");
    expect(panel).toHaveTextContent(english["errorHelp.baleOtherOrder.why"]);
    expect(panel).toHaveTextContent(english["errorHelp.baleOtherOrder.step2"]);
    expect(panel).toHaveTextContent("req-9");
    expect(screen.getByRole("link", { name: "Open loading #442" })).toHaveAttribute(
      "href",
      "/factory/sales/loading/new?orderId=442"
    );
  });

  it("adds the server's reason to a pop-up that does not give one, and what was sent", async () => {
    render(<Toaster />);
    await act(async () => {
      await refuse({ message: "Not enough stock" }, 409, { barcode: "884-1", password: "hunter2" });
      toast({ title: "Could not save", variant: "destructive" });
    });
    expect(screen.getByTestId("text-error-reason")).toHaveTextContent("Reason: Not enough stock");
    fireEvent.click(screen.getByTestId("button-toast-error-help"));
    const panel = await screen.findByTestId("error-help-panel");
    expect(panel).toHaveTextContent("884-1");
    expect(panel).not.toHaveTextContent("hunter2");
  });

  it("is not on an ordinary message", () => {
    render(<Toaster />);
    act(() => void toast({ title: "Saved" }));
    expect(screen.queryByTestId("button-toast-error-help")).toBeNull();
  });
});

describe("the i on an error inside a page", () => {
  it("explains the text next to it", async () => {
    render(
      <Alert variant="destructive">
        <AlertDescription>Voucher is not balanced: debit=10 credit=9</AlertDescription>
      </Alert>
    );
    fireEvent.click(screen.getByRole("button", { name: "How to fix this error" }));
    expect(await screen.findByTestId("error-help-panel")).toHaveTextContent(english["errorHelp.unbalanced.why"]);
  });
});

describe("matching a message to a refused request", () => {
  it("uses the same text, or a refusal just before it, and never an older unrelated one", async () => {
    await refuse({ message: "First reason" });
    const errors = getRecentApiErrors();
    const [first] = errors;
    const at = first?.at ?? 0;
    expect(findApiError(errors, "Failed: First reason", at + 30_000)).toBe(first);
    expect(findApiError(errors, "Could not save", at + 500)).toBe(first);
    expect(findApiError(errors, "Could not save", at + 5_000)).toBeUndefined();
  });

  it("reads only identifying fields from a request", () => {
    expect(submittedFacts(JSON.stringify({ scanCode: " B-7 ", token: "t", voucherNumber: 12 }))).toEqual([
      { key: "bale", value: "B-7" },
      { key: "voucher", value: "12" },
    ]);
    expect(submittedFacts("not json")).toEqual([]);
    expect(submittedFacts(new FormData())).toEqual([]);
  });
});

describe("the guide", () => {
  it.each([
    [{ text: TAKEN }, "baleOtherOrder"],
    [{ text: "Bale B-1 is already in this order" }, "baleSameOrder"],
    [{ text: "Bale B-1 is already scanned in dispatch batch D-4." }, "baleInBatch"],
    [{ text: "This bale has already been scanned: B-1, by omar." }, "baleScanned"],
    [{ text: "2 bale(s) are already linked to a mix batch: B-1 (MB-1)" }, "baleInMix"],
    [{ text: "Bale B-1 is in stock at Lubumbashi. Check that you are scanning at Lubumbashi." }, "baleLocation"],
    [{ text: "Bale B-1 is not available: its status is SOLD." }, "baleStatus"],
    [{ text: "Bale B-1 was not found in this company.", status: 404 }, "baleNotFound"],
    [
      { text: "A container with this number already exists. Please use a different container number." },
      "duplicateContainer",
    ],
    [{ text: "Insufficient stock for Shirt / Red / M. Available: 1" }, "notEnough"],
    [{ text: "x", code: "ACCOUNTING_PERIOD_CLOSED", status: 409 }, "periodClosed"],
    [{ text: "Missing confirmed USD exchange rate for ZMW" }, "exchangeRate"],
    [{ text: 'A record with the same name "A" already exists.' }, "duplicate"],
    [{ text: "This record is still used in vouchers. Remove it there first." }, "stillUsed"],
    [{ text: "Bale B-1 does not belong here", status: 403 }, "permission"],
    [{ text: "Weight is required", status: 400 }, "input"],
    [{ text: "An unexpected error occurred. Please try again.", status: 500 }, "server"],
    [{ text: "Hmm" }, "general"],
  ])("sorts %j", (error, topic) => {
    expect(errorTopic(error)).toBe(topic);
  });

  it("has the same text keys in every language, and steps for every cause", () => {
    expect(Object.keys(arabic)).toEqual(Object.keys(english));
    expect(Object.keys(french)).toEqual(Object.keys(english));
    expect(describeError("Weight is required", undefined, "/").steps.length).toBeGreaterThan(1);
    const causes = Object.keys(english).filter((key) => key.endsWith(".why") && key.split(".").length === 3);
    for (const why of causes) expect(english).toHaveProperty([why.replace(/why$/, "step1")]);
  });
});

describe("a company change while a refusal is on its way", () => {
  const reply = () => new Response(JSON.stringify({ message: TAKEN }), { status: 400 });

  it("drops a refusal whose text was still being read", async () => {
    const reading = refuse({ message: TAKEN });
    clearRecentApiErrors();
    await reading;
    expect(getRecentApiErrors()).toEqual([]);
  });

  it("drops the late reply to a request sent from the previous company, and keeps the new one's", async () => {
    const sentFrom = errorWorkspace();
    clearRecentApiErrors();
    rememberRefusedResponse(reply(), "/api/vouchers/1", "/api/vouchers/1", undefined, sentFrom);
    rememberRefusedResponse(reply(), "/api/vouchers/2", "/api/vouchers/2", undefined, errorWorkspace());
    await vi.waitFor(() => expect(getRecentApiErrors()).not.toEqual([]));
    expect(getRecentApiErrors().map((error) => error.path)).toEqual(["/api/vouchers/2"]);
  });
});
