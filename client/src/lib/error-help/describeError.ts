/** Everything the error help panel shows, worked out from a message and the refused request behind it. */
import type { ErrorFact, ErrorFactKey } from "@shared/errorFacts";
import { errorHelpCatalog, type ErrorHelpMessageKey } from "@/i18n/catalog/error-help";
import { errorTopic, type ErrorTopic } from "./errorTopics";
import type { RecentApiError } from "./recentApiErrors";

export interface ErrorAction {
  label: ErrorHelpMessageKey;
  params?: Record<string, string>;
  /** Where to go; without it the page is reloaded. */
  href?: string;
}

export interface ErrorDescription {
  message: string;
  facts: ErrorFact[];
  submitted: ErrorFact[];
  why: ErrorHelpMessageKey;
  steps: ErrorHelpMessageKey[];
  action?: ErrorAction;
}

const hasKey = (key: string): key is ErrorHelpMessageKey => key in errorHelpCatalog.english;

function stepsFor(topic: ErrorTopic): ErrorHelpMessageKey[] {
  return [1, 2, 3, 4].map((step) => `errorHelp.${topic}.step${step}`).filter(hasKey);
}

const RELOAD_TOPICS: ReadonlySet<ErrorTopic> = new Set(["stale", "alreadyDone", "permission", "companyChanged"]);
const OPEN_LOADING = /^(DRAFT|LOADING|PENDING_VERIFICATION)$/;

/** A button that opens the record to correct. It never changes anything by itself. */
function actionFor(topic: ErrorTopic, facts: ErrorFact[], page: string): ErrorAction | undefined {
  const value = (key: ErrorFactKey) => facts.find((fact) => fact.key === key)?.value;
  if (page.startsWith("/factory")) {
    const order = value("order");
    if (topic === "baleOtherOrder" && order && /^\d+$/.test(order)) {
      return OPEN_LOADING.test(value("status") ?? "")
        ? {
            label: "errorHelp.openOrder",
            params: { order },
            href: `/factory/sales/loading/new?orderId=${order}`,
          }
        : { label: "errorHelp.openInvoices", href: "/factory/invoicing?tab=invoices" };
    }
    if (topic === "baleInBatch") return { label: "errorHelp.openBatches", href: "/factory/dispatch-batches" };
    if (topic === "duplicateContainer") return { label: "errorHelp.openContainers", href: "/factory/containers" };
  }
  return RELOAD_TOPICS.has(topic) ? { label: "errorHelp.reload" } : undefined;
}

export function describeError(text: string, error: RecentApiError | undefined, page: string): ErrorDescription {
  const message = error?.message || text;
  const topic = errorTopic({ text: message, code: error?.code, status: error?.status });
  const facts = error?.facts ?? [];
  const named = new Set(facts.map((fact) => fact.value));
  const why = `errorHelp.${topic}.why`;
  return {
    message,
    facts,
    submitted: (error?.submitted ?? []).filter((fact) => !named.has(fact.value)),
    why: hasKey(why) ? why : "errorHelp.general.why",
    steps: stepsFor(topic),
    action: actionFor(topic, facts, page),
  };
}

/** Plain text to paste into a message to support. */
export function supportDetails(
  description: ErrorDescription,
  error: RecentApiError | undefined,
  page: string,
  shownAt: number
) {
  const facts = [...description.facts, ...description.submitted].map(({ key, value }) => `${key}: ${value}`);
  return [
    description.message,
    ...facts,
    `page: ${page}`,
    `time: ${new Date(error?.at ?? shownAt).toISOString()}`,
    ...(error ? [`request: ${error.method} ${error.path} (${error.status})`] : []),
    ...(error?.code ? [`code: ${error.code}`] : []),
    ...(error?.requestId ? [`error reference: ${error.requestId}`] : []),
  ].join("\n");
}
