// Extracted from ./FactoryContacts.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useSingleFlightAction } from "@/hooks/use-single-flight-action";
import { useTablePrefs } from "@/hooks/use-table-prefs";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { loadCompleteStructuredList, type CompleteStructuredList } from "@/lib/completeStructuredList";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { factoryContactColumns } from "./factoryContactColumns";
import { useToast } from "@/hooks/use-toast";
import { Check, Copy, NotebookText, PhoneCall, Tags, UsersRound } from "lucide-react";
import { EMPTY_FORM, type Contact, type ContactFilter } from "./useFactoryContactsStateModel";
export { CONTACT_COLUMNS, type Contact, type ContactFilter } from "./useFactoryContactsStateModel";

export function roleAccent(role: string): string {
  const value = role.toLowerCase();
  if (/strapping|rolls/.test(value))
    return "border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-200";
  if (/forklift|electric|maintenance/.test(value))
    return "border-warning-soft-border bg-warning-soft text-warning-soft-foreground";
  if (/bank|account/.test(value)) return "border-success-soft-border bg-success-soft text-success-soft-foreground";
  if (/fire|extinguish/.test(value))
    return "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground";
  if (/attorney|legal/.test(value))
    return "border-teal-300 bg-teal-100 text-teal-800 dark:border-teal-400/35 dark:bg-teal-500/15 dark:text-teal-200";
  return "border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-200";
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button
      onClick={handleCopy}
      type="button"
      aria-label={copied ? "Phone number copied" : "Copy phone number"}
      className="ms-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-indigo-100 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-indigo-400/20 dark:hover:text-indigo-200"
      title="Copy"
    >
      {copied ? <Check className="h-3 w-3 text-success-soft-foreground" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}

function fetchContacts(modeApiRequest: ReturnType<typeof getApiRequest>, signal: AbortSignal) {
  return loadCompleteStructuredList<Contact>(
    async (page, limit) =>
      (await modeApiRequest("GET", `${API.factory.contacts.path}?page=${page}&limit=${limit}`)).json(),
    { signal }
  );
}

export function useFactoryContactsState() {
  const formId = useId();
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateContact = recordChanges.canCreate("POST", "/api/factory/contacts");
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { execute: executeSave, pending: saving } = useSingleFlightAction();
  const { selectedCompany } = useCompany();
  const { prefs, setPrefs } = useTablePrefs("factory-contacts", { companyId: selectedCompany?.id });

  const pageSize = prefs.pageSize ?? 25;
  const visibility = prefs.columns ?? {};
  const show = (key: string) => visibility[key] !== false;

  const [search, setSearch] = useState("");
  const [contactFilter, setContactFilter] = useState<ContactFilter>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const contactsQuery = useQuery<CompleteStructuredList<Contact>>({
    queryKey: companyQueryKey(API.factory.contacts.path, selectedCompany?.id, "complete"),
    enabled: Boolean(selectedCompany?.id),
    queryFn: ({ signal }) => fetchContacts(modeApiRequest, signal),
  });
  const { data: contactList, isLoading, isError, refetch } = contactsQuery;
  const contacts = useMemo(() => contactList?.rows ?? [], [contactList]);
  const contactsComplete = contactList?.complete === true;

  const filtered = useFiltered(contacts, search, contactFilter);

  // Counts always use actual contact records, not demo values or current page size.
  const summaryCards = [
    {
      label: "Total Contacts",
      value: contacts.length,
      icon: UsersRound,
      tone: "border-blue-200 bg-blue-50 dark:border-blue-400/30 dark:bg-blue-900/60  ",
      iconTone: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
    },
    {
      label: "With Phone Number",
      value: contacts.filter((c) => c.numbers.some((n) => n.number.trim())).length,
      icon: PhoneCall,
      tone: "border-success-soft-border bg-emerald-50 dark:bg-emerald-900/50  ",
      iconTone: "bg-success-soft text-success-soft-foreground",
    },
    {
      label: "With Notes",
      value: contacts.filter((c) => Boolean(c.notes?.trim())).length,
      icon: NotebookText,
      tone: "border-warning-soft-border bg-amber-50 dark:bg-amber-900/50  ",
      iconTone: "bg-warning-soft text-warning-soft-foreground",
    },
    {
      label: "Unique Roles",
      value: new Set(contacts.map((c) => c.role?.trim().toLocaleLowerCase()).filter(Boolean)).size,
      icon: Tags,
      tone: "border-violet-200 bg-blue-50 dark:border-violet-400/30 dark:bg-blue-900/50  ",
      iconTone: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
    },
  ];
  const sortedContacts = useMemo(
    () => [...filtered].sort((a, b) => a.name.localeCompare(b.name) * (prefs.sortDir === "desc" ? -1 : 1)),
    [filtered, prefs.sortDir]
  );
  // Rules only for a complete list; they run before the client pages.
  const columnRules = useToolbarColumnRules(
    contactsComplete ? sortedContacts : [],
    factoryContactColumns,
    `factory-contacts:${selectedCompany?.id ?? "none"}`,
    "factory-contacts",
    "Contacts"
  );
  const orderedContacts = contactsComplete ? columnRules.filteredRows : sortedContacts;
  const {
    page: safePage,
    setPage,
    totalPages: pages,
    paginate,
  } = useClientTablePagination(orderedContacts.length, pageSize);
  const visibleContacts = paginate(orderedContacts);

  const saveMutation = useMutation({
    mutationFn: async (data: typeof EMPTY_FORM) => {
      if (editingContact && !recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const url = editingContact ? `/api/factory/contacts/${editingContact.id}` : "/api/factory/contacts";
      const method = editingContact ? "PATCH" : "POST";
      const res = await modeApiRequest(method, url, data);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Request failed" }));
        throw new Error(err.message);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/contacts"] });
      toast({ title: editingContact ? "Contact updated" : "Contact added" });
      setDialogOpen(false);
    },
    onError: (e: Error) => {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("DELETE", `/api/factory/contacts/${id}`);
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/contacts"] });
      toast({ title: "Contact deleted" });
      setDeleteTarget(null);
    },
    onError: () => {
      toast({ title: "Delete failed", description: "Could not delete contact", variant: "destructive" });
    },
  });

  const openNew = () => {
    saveMutation.reset();
    setEditingContact(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (c: Contact) => {
    saveMutation.reset();
    setEditingContact(c);
    setForm({
      name: c.name,
      role: c.role ?? "",
      numbers: c.numbers.length > 0 ? c.numbers : [{ label: "Mobile", number: "" }],
      notes: c.notes ?? "",
    });
    setDialogOpen(true);
  };

  const setNumber = (idx: number, field: "label" | "number", value: string) => {
    setForm((f) => {
      const nums = [...f.numbers];
      nums[idx] = { ...nums[idx], [field]: value };
      return { ...f, numbers: nums };
    });
  };

  const addNumber = () => setForm((f) => ({ ...f, numbers: [...f.numbers, { label: "", number: "" }] }));

  const removeNumber = (idx: number) => setForm((f) => ({ ...f, numbers: f.numbers.filter((_, i) => i !== idx) }));

  const handleSubmit = () => {
    if (saveMutation.isPending || saving) return;
    if (!form.name.trim()) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    void executeSave(() =>
      saveMutation.mutateAsync({
        ...form,
        numbers: form.numbers.filter((n) => n.number.trim()),
      })
    ).catch(() => {
      // Existing mutation.onError provides feedback.
    });
  };
  const contactSearch = { contactFilter, search, setContactFilter, setSearch };
  return {
    addNumber,
    canCreateContact,
    orderedContacts,
    columnRules,
    ...contactSearch,
    loadFailed: isError && !contactList,
    refetch,
    deleteMutation,
    deleteTarget,
    dialogOpen,
    editingContact,
    filtered,
    form,
    formId,
    handleSubmit,
    isLoading,
    openEdit,
    openNew,
    pageSize,
    pages,
    prefs,
    queryClient,
    recordChanges,
    removeNumber,
    safePage,
    saveMutation,
    saving,
    setDeleteTarget,
    setDialogOpen,
    setForm,
    setNumber,
    setPage,
    setPrefs,
    show,
    summaryCards,
    visibility,
    visibleContacts,
  };
}

function useFiltered(contacts: Contact[], search: string, contactFilter: ContactFilter) {
  return useMemo(
    () =>
      contacts.filter((c) => {
        const matchesSearch =
          !search.trim() ||
          searchAny(search, c.name, c.role, c.notes) ||
          c.numbers.some((n) => searchAny(search, n.number, n.label));
        const hasPhone = c.numbers.some((n) => n.number.trim().length > 0);
        const hasNotes = Boolean(c.notes?.trim());
        const matchesFilter =
          contactFilter === "all" ||
          (contactFilter === "has-phone" && hasPhone) ||
          (contactFilter === "has-notes" && hasNotes) ||
          (contactFilter === "missing-phone" && !hasPhone) ||
          (contactFilter === "missing-notes" && !hasNotes);
        return matchesSearch && matchesFilter;
      }),
    [contacts, search, contactFilter]
  );
}
