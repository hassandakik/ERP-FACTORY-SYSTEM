/** Raising a ticket, finding it, and working through the case. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { conversation, detail, openTickets, ticket } from "./ticketData";

const png = () => new File(["photo"], "photo.png", { type: "image/png" });

describe("the ticket list", () => {
  it("searches, filters and adds older tickets", async () => {
    const page = await openTickets();
    expect(await screen.findByRole("button", { name: /TK-0007/ })).toHaveTextContent(/Assigned: amina • ERP/);
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    const lastQuery = () => page.api.callsTo("GET", "/api/tickets").at(-1)?.query.toString();
    await waitFor(() => expect(lastQuery()).toBe("page=2"));
    await choose(page, screen.getByRole("combobox", { name: "Filter status" }), "Working on it");
    await waitFor(() => expect(lastQuery()).toBe("page=1&status=working"));
    await page.user.type(screen.getByRole("searchbox", { name: "Search tickets" }), "PV");
    await waitFor(() => expect(lastQuery()).toBe("page=1&q=PV&status=working"));
  });

  it("says when there are none and when they cannot be loaded", async () => {
    const page = await openTickets((api) => api.get("/api/tickets", { tickets: [], page: 1, hasMore: false }));
    expect(await screen.findByText("No tickets yet")).toBeInTheDocument();
    await page.user.type(screen.getByRole("searchbox", { name: "Search tickets" }), "gate");
    expect(await screen.findByText("No matching tickets.")).toBeInTheDocument();
    page.unmount();
    await openTickets((api) => api.get("/api/tickets", respond(403)));
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent("Unable to load tickets.");
  }, 15000);
});

describe("raising a ticket", () => {
  async function fillForm(page: Awaited<ReturnType<typeof openTickets>>) {
    await page.user.click(screen.getByRole("button", { name: "+ Create Ticket" }));
    await page.user.type(screen.getByRole("textbox", { name: "Ticket title" }), " Wrong amount ");
    await page.user.type(screen.getByRole("textbox", { name: "Describe the issue" }), "Should be 125");
    expect(screen.getByRole("button", { name: "Create ticket" })).toBeDisabled();
    await choose(page, screen.getByRole("combobox", { name: "Assign to employee" }), "amina");
  }

  it("sends the problem with its voucher and photo, then opens it", async () => {
    const page = await openTickets((api) => {
      api.get("/api/tickets/voucher-search", { records: [{ id: 3, reference: "PV-3", type: "Payment" }] });
      api.post("/api/tickets", respond(201, { ticket: ticket() }));
      api.post("/api/tickets/7/attachments", respond(201, { id: 5 }));
    });
    await fillForm(page);
    await choose(page, screen.getByRole("combobox", { name: "Issue type" }), "Stock Discrepancy");
    await choose(page, screen.getByRole("combobox", { name: "Priority" }), "Urgent");
    await choose(page, screen.getByRole("combobox", { name: "Employee associated with reported error" }), "karim");
    await page.user.type(screen.getByRole("textbox", { name: "Linked voucher (optional)" }), "PV");
    await page.user.click(await screen.findByRole("button", { name: "PV-3 — Payment" }));
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    await page.user.type(screen.getByRole("textbox", { name: "Linked voucher (optional)" }), "PV");
    await page.user.click(await screen.findByRole("button", { name: "PV-3 — Payment" }));
    await page.user.upload(screen.getByLabelText("Select initial ticket evidence"), png());
    expect(screen.getByText("photo.png")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Create ticket" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/tickets")).toEqual([
        {
          title: " Wrong amount ",
          description: "Should be 125",
          category: "Stock Discrepancy",
          priority: "urgent",
          assignedTo: "u1",
          sourceMode: "erp",
          reportedUserId: "u2",
          voucherId: 3,
        },
      ])
    );
    expect(await screen.findByRole("heading", { name: "Wrong amount" })).toBeInTheDocument();
    expect(page.api.callsTo("POST", "/api/tickets/7/attachments")).toHaveLength(1);
    expect(page.path()).toContain("/tickets");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the ticket and says so when only its photo is refused", async () => {
    const page = await openTickets((api) => {
      api.post("/api/tickets", respond(201, { ticket: ticket() }));
      api.post("/api/tickets/7/attachments", respond(400, { message: "Not a real image" }));
    });
    await fillForm(page);
    await page.user.upload(screen.getByLabelText("Take initial ticket photo"), png());
    await page.user.click(screen.getByRole("button", { name: "Create ticket" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ticket saved, but photo upload failed: Not a real image"
    );
    await page.user.click(screen.getByRole("button", { name: "Back to tickets" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the form when the ticket is refused, and can be left", async () => {
    const page = await openTickets((api) =>
      api.post("/api/tickets", respond(400, { message: "Assignee is not valid in the active company." }))
    );
    await fillForm(page);
    await page.user.upload(screen.getByLabelText("Select initial ticket evidence"), png());
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("photo.png")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Create ticket" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Assignee is not valid");
    expect(screen.getByRole("textbox", { name: "Describe the issue" })).toHaveValue("Should be 125");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("button", { name: /TK-0007/ })).toBeInTheDocument();
  });

  it("explains when employees or vouchers are not available", async () => {
    const page = await openTickets((api) => {
      api.get("/api/tickets/users", respond(403));
      api.get("/api/tickets/voucher-search", { records: [] });
    });
    await page.user.click(screen.getByRole("button", { name: "+ Create Ticket" }));
    await page.user.type(screen.getByRole("textbox", { name: "Linked voucher (optional)" }), "ZZ");
    expect(await screen.findByText("No matching vouchers.")).toBeInTheDocument();
    expect(await screen.findByText("Unable to load employees.", {}, { timeout: 8000 })).toBeInTheDocument();
  }, 15000);
});

describe("working on a case", () => {
  const openCase = (setup?: Parameters<typeof openTickets>[0]) => openTickets(setup, "/tickets?ticketId=7");

  it("shows the case, and tells the server once that the assignee has seen it", async () => {
    let seen = false;
    const page = await openCase((api) => {
      api.get("/api/tickets/7", () =>
        seen
          ? detail({ status: "seen" }, { start: true }, [{ id: 1, recordType: "voucher", displayReference: "PV-3" }])
          : detail({}, { seen: true })
      );
      api.post("/api/tickets/7/seen", () => {
        seen = true;
        return { ticket: ticket({ status: "seen" }) };
      });
      api.post("/api/tickets/7/start", { ticket: ticket({ status: "working" }) });
    });
    expect(await screen.findByText("Linked voucher: PV-3")).toBeInTheDocument();
    expect(page.sent("POST", "/api/tickets/7/seen")).toEqual([{}]);
    expect(screen.getByText("Assigned: amina")).toBeInTheDocument();
    expect(await screen.findByText("Please check")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "receipt.png" })).toHaveAttribute("src", "/api/tickets/7/attachments/1");
    expect(screen.getByRole("link", { name: "note.pdf" })).toHaveAttribute("href", "/api/tickets/7/attachments/2");
    expect(screen.getByText("Still wrong")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Start working" }));
    await waitFor(() => expect(page.sent("POST", "/api/tickets/7/start")).toEqual([{}]));
  });

  it("closes it with an explanation, or keeps the explanation when refused", async () => {
    const page = await openCase((api) => {
      api.get("/api/tickets/7", detail({ status: "working" }, { finalize: true }));
      api.post("/api/tickets/7/finalize", respond(403, { message: "Action is not permitted for this ticket" }));
    });
    const note = await screen.findByRole("textbox", { name: "Correction / resolution explanation" });
    expect(screen.getByRole("button", { name: "Finalize ticket" })).toBeDisabled();
    await page.user.type(note, "Amount fixed");
    await page.user.click(screen.getByRole("button", { name: "Finalize ticket" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Action is not permitted for this ticket");
    expect(note).toHaveValue("Amount fixed");
    page.api.post("/api/tickets/7/finalize", { ticket: ticket({ status: "finalized" }) });
    page.api.get("/api/tickets/7", detail({ status: "finalized" }, { reopen: true }));
    await page.user.click(screen.getByRole("button", { name: "Finalize ticket" }));
    expect(await screen.findByText(/^Finalized\. The creator/)).toBeInTheDocument();
    expect(page.sent("POST", "/api/tickets/7/finalize").at(-1)).toEqual({ resolutionNote: "Amount fixed" });
    await page.user.type(screen.getByRole("textbox", { name: "Reason to reopen" }), "Still wrong");
    await page.user.click(screen.getByRole("button", { name: "Reopen ticket" }));
    await waitFor(() => expect(page.sent("POST", "/api/tickets/7/reopen")).toEqual([{ reason: "Still wrong" }]));
  });

  it("adds comments and evidence", async () => {
    const page = await openCase((api) => api.get("/api/tickets/7/conversation", { ...conversation, comments: [] }));
    expect(await screen.findByText("No comments yet.")).toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: "Add a comment or correction update" });
    await page.user.type(box, " Checked ");
    page.api.get("/api/tickets/7/conversation", conversation);
    await page.user.click(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(page.sent("POST", "/api/tickets/7/comments")).toEqual([{ body: "Checked" }]));
    expect(await screen.findByText("Please check")).toBeInTheDocument();
    expect(box).toHaveValue("");
    await page.user.upload(
      screen.getByLabelText("Upload ticket evidence"),
      new File([], "empty.pdf", { type: "application/pdf" })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("File must be between 1 byte and 5 MB.");
    await page.user.click(screen.getByRole("button", { name: "Take photo" }));
    await page.user.click(screen.getByRole("button", { name: "Upload file" }));
    await page.user.upload(screen.getByLabelText("Capture ticket photo"), png());
    await waitFor(() => expect(page.api.callsTo("POST", "/api/tickets/7/attachments")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    page.api.post("/api/tickets/7/comments", respond(403, { message: "Access denied" }));
    await page.user.type(box, "Again");
    await page.user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
    expect(box).toHaveValue("Again");
  });

  it("says when the case is not theirs, and goes back", async () => {
    const page = await openCase((api) => api.get("/api/tickets/7", respond(404)));
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent("You cannot access this ticket.");
    await page.user.click(screen.getByRole("button", { name: "Back to tickets" }));
    await page.user.click(await screen.findByRole("button", { name: /TK-0007/ }));
    expect(
      await within(screen.getByRole("main")).findByRole("button", { name: "Back to tickets" })
    ).toBeInTheDocument();
  }, 15000);
});
