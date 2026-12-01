/**
 * Automated axe-core scan of the shared UI primitives (WCAG 2.x A/AA + best practice).
 *
 * Every screen is built from these components, so a violation here repeats across
 * the app. Each case renders a realistic composition and asserts axe reports no
 * violations. Colour contrast and other layout rules run in the real-browser scan
 * (scripts/verify-axe-browser-scan.mjs); see tests/ui/axe.ts for the split.
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations, runAxe } from "./axe";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErpMobileRecordCard, ErpMobileRecordList, ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, EmptyState, LoadingState } from "@/components/ui/page-state";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  AccessibleRegion,
  HorizontalScrollRegion,
  LiveRegion,
  ResponsiveActions,
  ResponsiveToolbar,
  SkipLink,
} from "@/components/ui/responsive-accessibility";
import {
  ResponsiveDataList,
  ResponsiveDataListEmpty,
  ResponsiveDataListItem,
  ResponsiveDataListTitle,
} from "@/components/ui/responsive-data-list";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ t: (key: string) => key, language: "en", direction: "ltr" }),
}));

afterEach(cleanup);

describe("axe helper", () => {
  // Guards the scanner itself: a scan that silently checks nothing would pass every case below.
  it("reports real violations", async () => {
    render(
      <div>
        <img src="/logo.png" />
        <button type="button" />
        <input type="text" />
      </div>
    );
    const results = await runAxe(document.body);
    const ids = results.violations.map((violation) => violation.id).sort();
    expect(ids).toEqual(expect.arrayContaining(["button-name", "image-alt", "label"]));
    await expect(expectNoAxeViolations(document.body)).rejects.toThrow(/button-name/);
  });

  it("checks page-level rules when asked to scan a full page", async () => {
    render(<div>Loose content with no landmarks</div>);
    const results = await runAxe(document.body, { page: true });
    expect(results.violations.map((violation) => violation.id)).toContain("region");
  });
});

describe("axe scan: responsive accessibility primitives", () => {
  it("skip link, landmarks, toolbar, actions, live region and scroll region", async () => {
    render(
      <>
        <SkipLink />
        <AccessibleRegion as="header" label="Application header">
          <h1>Workspace</h1>
        </AccessibleRegion>
        <main id="main-content" tabIndex={-1}>
          <ResponsiveToolbar label="Invoice filters">
            <Label htmlFor="from">From</Label>
            <Input id="from" type="date" />
          </ResponsiveToolbar>
          <ResponsiveActions label="Invoice actions">
            <Button>Save</Button>
            <Button variant="outline">Cancel</Button>
          </ResponsiveActions>
          <LiveRegion>Saved</LiveRegion>
          <HorizontalScrollRegion label="Accounts table">
            <table>
              <caption>Accounts</caption>
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Cash</td>
                  <td>100</td>
                </tr>
              </tbody>
            </table>
          </HorizontalScrollRegion>
        </main>
      </>
    );
    await expectNoAxeViolations(document.body, { page: true });
  });
});

describe("axe scan: content and status", () => {
  it("cards, alerts, badges, progress and page states", async () => {
    render(
      <div>
        <Card>
          <CardHeader>
            <CardTitle>Monthly production</CardTitle>
            <CardDescription>Bales produced this month</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge>Posted</Badge>
            <Progress value={40} aria-label="Production target progress" />
          </CardContent>
          <CardFooter>
            <Button>Open report</Button>
          </CardFooter>
        </Card>
        <Alert>
          <AlertTitle>Period closed</AlertTitle>
          <AlertDescription>Entries before 1 Jan cannot be edited.</AlertDescription>
        </Alert>
        <LoadingState title="Loading invoices" />
        <EmptyState
          title="No invoices"
          description="Create the first invoice."
          actionLabel="New invoice"
          onAction={() => {}}
        />
        <ErrorState title="Could not load invoices" description="Try again." actionLabel="Retry" onAction={() => {}} />
      </div>
    );
    await expectNoAxeViolations(document.body);
  });

  it("data tables with caption and header cells", async () => {
    render(
      <Table>
        <TableCaption>Trial balance</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Account</TableHead>
            <TableHead>Debit</TableHead>
            <TableHead>Credit</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Cash</TableCell>
            <TableCell>100.00</TableCell>
            <TableCell>0.00</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
    await expectNoAxeViolations(document.body);
  });

  it("responsive data lists and mobile record cards", async () => {
    render(
      <div>
        <ResponsiveDataList aria-label="Customers">
          <ResponsiveDataListItem>
            <ResponsiveDataListTitle>Acme Trading</ResponsiveDataListTitle>
          </ResponsiveDataListItem>
        </ResponsiveDataList>
        <ResponsiveDataListEmpty>No suppliers yet</ResponsiveDataListEmpty>
        <ErpMobileSummaryGrid items={[{ label: "Total", value: "$ 1,200" }]} />
        <ErpMobileRecordList aria-label="Vouchers">
          <ErpMobileRecordCard
            title="JV-12"
            subtitle="12 Jan 2026"
            value="$ 1,200"
            fields={[{ label: "Account", value: "Cash" }]}
            details={[{ label: "Memo", value: "Opening" }]}
            onOpen={() => {}}
            openLabel="Open JV-12"
          />
          <ErpMobileRecordCard title="JV-13" actions={<Button size="sm">Post</Button>} />
        </ErpMobileRecordList>
      </div>
    );
    await expectNoAxeViolations(document.body);
  });

  it("pagination", async () => {
    render(
      <Pagination>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious href="#page-1" />
          </PaginationItem>
          <PaginationItem>
            <PaginationLink href="#page-1">1</PaginationLink>
          </PaginationItem>
          <PaginationItem>
            <PaginationLink href="#page-2" isActive>
              2
            </PaginationLink>
          </PaginationItem>
          <PaginationItem>
            <PaginationNext href="#page-3" />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    );
    await expectNoAxeViolations(document.body);
  });
});

describe("axe scan: form controls", () => {
  function InvoiceForm() {
    const form = useForm({ defaultValues: { reference: "", notes: "" } });
    return (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(() => {})}>
          <FormField
            control={form.control}
            name="reference"
            rules={{ required: "Reference is required" }}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Reference</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormDescription>Printed on the invoice.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="notes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Notes</FormLabel>
                <FormControl>
                  <Textarea {...field} />
                </FormControl>
              </FormItem>
            )}
          />
          <Button type="submit">Save</Button>
        </form>
      </Form>
    );
  }

  it("react-hook-form fields, before and after validation errors", async () => {
    render(<InvoiceForm />);
    await expectNoAxeViolations(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Reference is required");
    expect(screen.getByLabelText("Reference")).toHaveAttribute("aria-invalid", "true");
    await expectNoAxeViolations(document.body);
  });

  it("checkbox, switch, radio group and search field", async () => {
    function Controls() {
      const [query, setQuery] = React.useState("cash");
      return (
        <div>
          <div>
            <Checkbox id="include-zero" />
            <Label htmlFor="include-zero">Include zero balances</Label>
          </div>
          <div>
            <Switch id="show-costs" />
            <Label htmlFor="show-costs">Show costs</Label>
          </div>
          <RadioGroup defaultValue="cost" aria-label="Valuation mode">
            <div>
              <RadioGroupItem value="cost" id="valuation-cost" />
              <Label htmlFor="valuation-cost">Cost</Label>
            </div>
            <div>
              <RadioGroupItem value="selling" id="valuation-selling" />
              <Label htmlFor="valuation-selling">Selling</Label>
            </div>
          </RadioGroup>
          <SearchField value={query} onValueChange={setQuery} aria-label="Search accounts" />
        </div>
      );
    }
    render(<Controls />);
    await expectNoAxeViolations(document.body);
  });

  it("search field falls back to its placeholder as the accessible name", async () => {
    render(<SearchField value="" onValueChange={() => {}} placeholder="Search customers" />);
    expect(screen.getByRole("searchbox", { name: "Search customers" })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });
});

describe("axe scan: overlays (scanned while open)", () => {
  it("dialog", async () => {
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>New customer</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New customer</DialogTitle>
            <DialogDescription>Enter the customer details.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="customer-name">Name</Label>
          <Input id="customer-name" />
          <DialogFooter>
            <Button>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
    fireEvent.click(screen.getByRole("button", { name: "New customer" }));
    expect(await screen.findByRole("dialog", { name: "New customer" })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("alert dialog", async () => {
    render(
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive">Delete</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete invoice?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete invoice?" })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("sheet", async () => {
    render(
      <Sheet>
        <SheetTrigger asChild>
          <Button>Filters</Button>
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>Narrow the list.</SheetDescription>
          </SheetHeader>
          <Label htmlFor="sheet-status">Status</Label>
          <Input id="sheet-status" />
        </SheetContent>
      </Sheet>
    );
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(await screen.findByRole("dialog", { name: "Filters" })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("dropdown menu", async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>Actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Export</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem>Excel</DropdownMenuItem>
          <DropdownMenuItem>PDF</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    const trigger = screen.getByRole("button", { name: "Actions" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("select", async () => {
    render(
      <div>
        <Label htmlFor="currency">Currency</Label>
        <Select defaultValue="usd">
          <SelectTrigger id="currency">
            <SelectValue placeholder="Choose currency" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="usd">USD</SelectItem>
            <SelectItem value="lbp">LBP</SelectItem>
          </SelectContent>
        </Select>
      </div>
    );
    // Closed state: the combobox must be labelled.
    expect(screen.getByRole("combobox", { name: "Currency" })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);

    fireEvent.pointerDown(screen.getByRole("combobox"), { button: 0, ctrlKey: false, pointerType: "mouse" });
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it("tabs", async () => {
    render(
      <Tabs defaultValue="summary">
        <TabsList aria-label="Report sections">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="summary">Summary content</TabsContent>
        <TabsContent value="details">Details content</TabsContent>
      </Tabs>
    );
    await expectNoAxeViolations(document.body);
  });
});
