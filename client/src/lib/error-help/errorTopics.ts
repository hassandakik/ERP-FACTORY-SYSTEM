/**
 * Sorts an error into a topic of the help guide (i18n/catalog/error-help): the
 * cause and the steps to fix it. The first matching row wins, so specific
 * topics come before general ones. English text is matched because servers
 * answer in English; a translated message falls back to its code and status.
 */
export interface ExplainableError {
  text: string;
  code?: string;
  status?: number;
}

interface TopicRule {
  topic: string;
  text?: RegExp;
  code?: RegExp;
  status?: (status: number) => boolean;
}

const RULES = [
  {
    topic: "session",
    code: /^(AUTH_REQUIRED|NOT_AUTHENTICATED)$/,
    status: (s) => s === 401,
    text: /session (has )?expired|not authenticated/i,
  },
  { topic: "companyChanged", code: /^COMPANY_(SESSION_CHANGED|SCOPE_INVALID)$/ },
  {
    topic: "periodClosed",
    code: /PERIOD_(CLOSED|LOCKED)/,
    text: /period .*(closed|locked)|(closed|locked) .*period|books are closed/i,
  },
  { topic: "noCompany", text: /no company selected|select a company/i },
  {
    topic: "permission",
    code: /FORBIDDEN|PERMISSION/,
    status: (s) => s === 403,
    text: /permission|access denied|not allowed to|only (an? )?(admin|owner|authorized)/i,
  },
  { topic: "offlineCopy", code: /^OFFLINE_PC_LOCAL_/ },
  {
    topic: "offline",
    code: /^OFFLINE_/,
    text: /failed to fetch|network ?error|no (internet )?connection|you are offline/i,
  },
  { topic: "tooMany", status: (s) => s === 429, text: /too many requests/i },
  {
    topic: "stale",
    code: /STALE|VERSION_CONFLICT/,
    text: /changed (concurrently|while|since)|is stale|someone else|another user|reload (it |the page )?(and|before)/i,
  },
  { topic: "baleSameOrder", text: /already (in|loaded in|added to) this (order|load)/i },
  {
    topic: "baleOtherOrder",
    text: /bale.*(already (in|on|loaded on|linked to|assigned to)[^.]*(invoice|loading|order|load\b)|reserved for|on a customer loading)/i,
  },
  { topic: "baleInBatch", text: /bale.*dispatch batch/i },
  { topic: "baleInMix", text: /linked to a mix batch/i },
  { topic: "baleScanned", text: /already (been )?scanned/i },
  { topic: "baleLocation", text: /bale.*(in stock at|has no location)|not at (this|the selected) location/i },
  {
    topic: "baleStatus",
    text: /bale.*(not available|no longer available|its status is|already (been )?(sold|repacked|dispatched))|sold bale/i,
  },
  { topic: "baleNotFound", text: /bale.*(not found|no longer exist)|no bale found/i },
  { topic: "alreadyImported", text: /already (been )?imported|duplicate .*import/i },
  { topic: "duplicateContainer", text: /container.*(already exists|already in use|number already)/i },
  { topic: "importRows", text: /\brows? #?\d+|validation errors|spreadsheet|workbook/i },
  {
    topic: "file",
    status: (s) => s === 413,
    text: /file (is )?(too large|exceeds|type)|upload(ed)? (limit|file)|unsupported file/i,
  },
  {
    topic: "notEnough",
    text: /insufficient|not enough|exceeds? (the |its |current )?(available|remaining|stock|\w+ balance)|only has .*remaining|negative stock/i,
  },
  {
    topic: "unbalanced",
    code: /UNBALANCED/,
    text: /not balanced|unbalanced|does not balance|debits? .*(equal|match).*credits?/i,
  },
  { topic: "exchangeRate", code: /FX_RATE|EXCHANGE_RATE/, text: /exchange rate|\bfx rate|usd rate/i },
  { topic: "stillUsed", text: /still used in|is in use|still (has|have) |has linked|linked records/i },
  {
    topic: "duplicate",
    code: /DUPLICATE/,
    text: /already (exists|exist|taken|used|assigned)|duplicate|with the same/i,
  },
  { topic: "proforma", text: /proforma/i },
  {
    topic: "account",
    text: /account.*(not found|missing|inactive|not configured|not set|unavailable)|not configured/i,
  },
  { topic: "alreadyDone", text: /already/i },
  {
    topic: "wrongStatus",
    text: /cannot .*(finali[sz]ed|dispatched|cancelled|closed|locked|offloaded|posted|deleted|invoiced)|only .*(draft|open|pending|active|finali[sz]ed)|\bis (finali[sz]ed|cancelled|closed|locked)/i,
  },
  { topic: "notFound", status: (s) => s === 404, text: /not found|no longer exists?/i },
  { topic: "busy", status: (s) => s === 502 || s === 503 || s === 504, text: /temporarily|timed? ?out|busy/i },
  { topic: "server", status: (s) => s >= 500, text: /unexpected error|server error/i },
  {
    topic: "input",
    status: (s) => s === 400 || s === 422,
    text: /required|invalid|missing|must|enter |select |choose |please /i,
  },
] as const satisfies readonly TopicRule[];

export type ErrorTopic = (typeof RULES)[number]["topic"] | "general";

function matches(rule: TopicRule, error: ExplainableError): boolean {
  if (error.code && rule.code?.test(error.code)) return true;
  return Boolean(rule.text?.test(error.text));
}

/** The message and code decide first; the status only when neither says anything. */
export function errorTopic(error: ExplainableError): ErrorTopic {
  const rules: readonly (TopicRule & { topic: ErrorTopic })[] = RULES;
  const { status } = error;
  // A 401 and a 403 mean one thing, whatever their text mentions.
  if (status === 401) return "session";
  if (status === 403) return "permission";
  const byText = rules.find((rule) => matches(rule, error));
  if (byText) return byText.topic;
  if (status === undefined) return "general";
  return rules.find((rule) => rule.status?.(status))?.topic ?? "general";
}
