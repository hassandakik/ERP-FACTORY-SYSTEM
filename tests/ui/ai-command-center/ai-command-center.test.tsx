/** AI Command Center: planning a task, following it, and approving or rejecting its drafts. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import AICommandCenter from "@/pages/ai-command-center/AICommandCenter";
import { timeAgo } from "@/pages/ai-command-center/useAICommandCenterState";
import type { AgentTask, PlanStep } from "@/pages/ai-command-center/ApprovalCard";
import { answer, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const TASKS = "/api/ai-agent/tasks";
const step = (id: string, over: Partial<PlanStep> = {}): PlanStep => ({
  id,
  name: `Step ${id}`,
  tool: "find_items",
  params: {},
  requiresApproval: false,
  status: "pending",
  ...over,
});
const task = (id: number, over: Partial<AgentTask> = {}, steps = [step("a")]): AgentTask => ({
  id,
  taskType: "stock_check",
  userInstruction: `Instruction ${id}`,
  status: "planned",
  planJson: { taskType: "stock_check", description: "Look at stock", steps },
  errorMessage: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});
const approval = {
  id: 90,
  taskId: 5,
  actionType: "create_voucher_draft",
  actionLabel: "Payment to ACME",
  previewJson: { amount: 5000 },
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function openPage(options: RenderPageOptions = {}) {
  return renderPage(<AICommandCenter />, {
    ...options,
    api: (api) => {
      api.get(TASKS, [task(5), task(6, { status: "failed" })]);
      api.get(`${TASKS}/5`, { ...task(5), approvals: [] });
      options.api?.(api);
    },
  });
}
async function openTask(page: ReturnType<typeof openPage>, id = 5) {
  await page.user.click(screen.getByTestId("tab-history"));
  await page.user.click(await screen.findByTestId(`button-task-history-${id}`));
}

describe("giving a job", () => {
  it("sends the instruction, then keeps the worker going until it is finished", async () => {
    const page = openPage({
      api: (api) => {
        api.post(TASKS, respond(201, task(5)));
        let runs = 0;
        api.post(`${TASKS}/5/run`, () => ({ status: ++runs < 3 ? "planned" : "completed" }));
      },
    });
    expect(screen.getByTestId("button-submit-instruction")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Create a supplier called ACME Trading" }));
    expect(screen.getByTestId("textarea-instruction")).toHaveValue("Create a supplier called ACME Trading");
    fill("textarea-instruction", "  Check stock  ");
    await page.user.click(screen.getByTestId("button-submit-instruction"));
    await waitFor(() => expect(page.sent("POST", `${TASKS}/5/run`)).toEqual([{}, {}, {}]));
    expect(page.sent("POST", TASKS)).toEqual([{ instruction: "Check stock" }]);
    expect(await screen.findByTestId("card-active-task")).toHaveTextContent(/Instruction 5.*Look at stock/);
    expect(screen.getByTestId("textarea-instruction")).toHaveValue("");
  });

  it("reads an attached purchase order and sends its lines with the job", async () => {
    const line = { rawName: "Shoes", rawCode: "S1", itemName: "Shoes", stockItemId: 3, qty: "2", rate: "5" };
    const page = openPage({
      api: (api) => {
        api.post("/api/chatbot/parse-po-file", {
          poNumber: "PO1",
          supplierId: 7,
          lines: [{ ...line, stockItemName: "Shoes", lineTotal: "10" }],
          allSuppliers: [{ id: 7 }],
        });
        api.post(TASKS, respond(201, task(5)));
        api.post(`${TASKS}/5/run`, { status: "completed" });
      },
    });
    fill("textarea-instruction", "Import this");
    await page.user.upload(screen.getByTestId("input-file-upload"), new File(["x"], "po.xlsx"));
    await page.user.click(screen.getByTestId("button-submit-instruction"));
    await waitFor(() => expect(page.sent("POST", TASKS)).toHaveLength(1));
    expect(page.sent("POST", TASKS)[0]).toEqual({
      instruction: "Import this",
      attachment: { fileName: "po.xlsx", poNumber: "PO1", supplierId: 7, lines: [line] },
    });
  });

  it("gives no job when the file cannot be read", async () => {
    const page = openPage({
      api: (api) => api.post("/api/chatbot/parse-po-file", respond(400, { message: "File has no data rows" })),
    });
    fill("textarea-instruction", "Import this");
    await page.user.upload(screen.getByTestId("input-file-upload"), new File(["x"], "po.xlsx"));
    await page.user.click(screen.getByTestId("button-submit-instruction"));
    expect(await screen.findByText("File has no data rows")).toBeInTheDocument();
    expect(page.sent("POST", TASKS)).toEqual([]);
  });

  it("submits with Ctrl+Enter and keeps the text when refused", async () => {
    const page = openPage({ api: (api) => api.post(TASKS, respond(429, { message: "Too many tasks" })) });
    await page.user.type(screen.getByTestId("textarea-instruction"), "Check stock{Control>}{Enter}{/Control}");
    expect(await screen.findByText("Too many tasks")).toBeInTheDocument();
    expect(screen.getByTestId("textarea-instruction")).toHaveValue("Check stock");
  });
});

describe("following a task", () => {
  it("runs a planned task and shows its steps", async () => {
    const page = openPage({ api: (api) => api.post(`${TASKS}/5/run`, { status: "completed" }) });
    await openTask(page);
    await page.user.click(await screen.findByTestId("button-run-task"));
    await waitFor(() => expect(page.sent("POST", `${TASKS}/5/run`)).toEqual([{}]));
    page.api.post(`${TASKS}/5/run`, respond(409, { message: "Already running" }));
    await page.user.click(await screen.findByTestId("button-run-task"));
    expect(await screen.findByText("Already running")).toBeInTheDocument();
  });

  it("shows results, errors and progress of a failed task", async () => {
    const steps = [
      step("a", { status: "completed", result: { items: 3 } }),
      step("b", { status: "failed", error: "No access" }),
      step("c", { status: "skipped" }),
    ];
    const failed = task(5, { status: "failed", errorMessage: "Stopped at step b" }, steps);
    const page = openPage({ api: (api) => api.get(`${TASKS}/5`, { ...failed, approvals: [] }) });
    await openTask(page);
    expect(await screen.findByText("Stopped at step b")).toBeInTheDocument();
    await page.user.click(screen.getByText("Step a"));
    expect(screen.getByText(/"items": 3/)).toBeInTheDocument();
    await page.user.click(screen.getByText("Step b"));
    expect(screen.getAllByText("No access")).toHaveLength(2);
    expect(screen.queryByTestId("button-cancel-task")).toBeNull();
  });

  it("cancels only after the confirmation", async () => {
    const page = openPage({ confirmHost: true, api: (api) => api.delete(`${TASKS}/5`, { success: true }) });
    await openTask(page);
    await page.user.click(await screen.findByTestId("button-cancel-task"));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-cancel-task"));
    await answer(page, /confirm|delete|continue/i);
    await waitFor(() => expect(page.sent("DELETE", `${TASKS}/5`)).toHaveLength(1));
  });

  it("shows the answer of a finished job, takes a reply, and starts afresh", async () => {
    const steps = [step("a", { tool: "agentReply", name: "Which supplier?", status: "completed" })];
    const page = openPage({
      api: (api) => {
        api.get(`${TASKS}/5`, { ...task(5, { status: "completed" }, steps), approvals: [] });
        api.post(`${TASKS}/5/run`, { status: "completed" });
      },
    });
    await openTask(page);
    expect(await screen.findByText("Which supplier?")).toBeInTheDocument();
    expect(screen.getByTestId("button-send-reply")).toBeDisabled();
    fill("textarea-reply", " ACME ");
    await page.user.click(screen.getByTestId("button-send-reply"));
    await waitFor(() => expect(page.sent("POST", `${TASKS}/5/run`)).toEqual([{ message: "ACME" }]));
    await page.user.click(screen.getByTestId("button-clear-task"));
    expect(await screen.findByText("No active task")).toBeInTheDocument();
  });
});

describe("approvals", () => {
  const waiting = (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) =>
    api.get(`${TASKS}/5`, {
      ...task(5, { status: "waiting_for_approval" }),
      approvals: [approval, { ...approval, id: 91, status: "approved", actionLabel: "Older draft" }],
    });

  it("opens the drafts that wait, with their preview, and approves one", async () => {
    const page = openPage({
      api: (api) => {
        waiting(api);
        api.post("/api/ai-agent/approvals/90/approve", { success: true, message: null, taskStatus: "planned" });
        api.post(`${TASKS}/5/run`, { status: "completed" });
      },
    });
    await openTask(page);
    expect(await screen.findByTestId("card-approval-90")).toHaveTextContent(/Payment to ACME.*create voucher draft/);
    expect(screen.queryByText("Older draft")).toBeNull();
    // Shown from the start, so nothing is approved unseen.
    expect(screen.getByText("5000")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-preview-90"));
    expect(screen.queryByText("5000")).toBeNull();
    await page.user.click(screen.getByTestId("button-approve-90"));
    expect(await screen.findByText("Saved in the ERP")).toBeInTheDocument();
    expect(page.sent("POST", "/api/ai-agent/approvals/90/approve")).toEqual([{}]);
    await waitFor(() => expect(page.sent("POST", `${TASKS}/5/run`)).toEqual([{}]));
  });

  it("says when an approved change could not be saved", async () => {
    const page = openPage({
      api: (api) => {
        waiting(api);
        const refused = { success: false, message: "Period is closed", taskStatus: "failed" };
        api.post("/api/ai-agent/approvals/90/approve", refused);
      },
    });
    await openTask(page);
    await page.user.click(await screen.findByTestId("button-approve-90"));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    expect(page.sent("POST", `${TASKS}/5/run`)).toEqual([]);
  });

  it("rejects a draft, and shows a refused approval", async () => {
    const page = openPage({
      api: (api) => {
        waiting(api);
        api.post("/api/ai-agent/approvals/90/approve", respond(409, { message: "Draft changed" }));
        api.post("/api/ai-agent/approvals/90/reject", { success: true });
      },
    });
    await openTask(page);
    await page.user.click(await screen.findByTestId("button-approve-90"));
    expect(await screen.findByText("Draft changed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reject-90"));
    expect(await screen.findByText("Action rejected. Task cancelled.")).toBeInTheDocument();
  });
});

describe("the history", () => {
  it("says when there are no tasks, and reads again after a failure", async () => {
    const page = openPage({ api: (api) => api.get(TASKS, respond(403, {})) });
    await page.user.click(screen.getByTestId("tab-history"));
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
    page.api.get(TASKS, []);
    await page.user.click(retry);
    expect(await screen.findByText("No tasks yet")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-approvals"));
    expect(await screen.findByText("No pending approvals")).toBeInTheDocument();
  }, 15000);

  it.each([
    [30, "just now"],
    [600, "10m ago"],
    [7200, "2h ago"],
    [200000, "2d ago"],
  ])("tells the age of a task %i seconds old", (seconds, text) => {
    expect(timeAgo(new Date(Date.now() - seconds * 1000).toISOString())).toBe(text);
  });
});
