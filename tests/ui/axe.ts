/**
 * Automated accessibility scanning for the frontend test suite (axe-core).
 *
 * `expectNoAxeViolations(node)` runs axe against a rendered DOM subtree and fails
 * the test with a readable report of every violation: the rule, its WCAG tags,
 * the help URL and the offending elements.
 *
 * What jsdom can and cannot check
 * -------------------------------
 * jsdom has no layout or paint, so axe cannot compute colour contrast, target
 * size or anything that depends on rendered geometry. Those rules are disabled
 * here and covered by the real-browser scan (scripts/verify-axe-browser-scan.mjs),
 * which runs the same axe-core build against the built app in Chromium.
 *
 * Isolated components are not whole pages, so the page-level rules (one <main>,
 * a level-one heading, content inside landmarks, a document title/lang) are off
 * by default. Pass `{ page: true }` when the scanned node is a full screen.
 */
import axe from "axe-core";

export const AXE_WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] as const;

/** Rules that need real layout/paint; the browser scan runs them. */
const LAYOUT_DEPENDENT_RULES = [
  "color-contrast",
  "color-contrast-enhanced",
  "target-size",
  "scrollable-region-focusable",
];

/** Rules that only make sense for a complete document, not a component fragment. */
const PAGE_LEVEL_RULES = [
  "region",
  "landmark-one-main",
  "page-has-heading-one",
  "document-title",
  "html-has-lang",
  "html-lang-valid",
  "bypass",
  "landmark-no-duplicate-main",
  "landmark-unique",
  "landmark-complementary-is-top-level",
  "landmark-main-is-top-level",
  "landmark-banner-is-top-level",
  "landmark-contentinfo-is-top-level",
  "heading-order",
];

export interface AxeScanOptions {
  /** Treat the node as a full page and keep the page-level rules on. */
  page?: boolean;
  /** Extra rule ids to disable, each with a reason recorded at the call site. */
  disableRules?: string[];
}

function ruleConfig(options: AxeScanOptions): Record<string, { enabled: boolean }> {
  const off = [...LAYOUT_DEPENDENT_RULES, ...(options.page ? [] : PAGE_LEVEL_RULES), ...(options.disableRules ?? [])];
  return Object.fromEntries(off.map((id) => [id, { enabled: false }]));
}

// axe keeps global state and refuses overlapping runs; serialise calls.
let queue: Promise<unknown> = Promise.resolve();

export async function runAxe(
  node: Element | Document = document,
  options: AxeScanOptions = {}
): Promise<axe.AxeResults> {
  const run = queue.then(() =>
    axe.run(node as axe.ElementContext, {
      runOnly: { type: "tag", values: [...AXE_WCAG_TAGS] },
      rules: ruleConfig(options),
      resultTypes: ["violations"],
      // axe is never injected into child frames here and jsdom frames cannot answer
      // its messages, so entering one only crashes the scan. The <iframe> element
      // itself (its title, for example) is still checked.
      iframes: false,
    })
  );
  queue = run.catch(() => undefined);
  return run;
}

export function formatAxeViolations(violations: axe.Result[]): string {
  return violations
    .map((violation) => {
      const wcag = violation.tags.filter((tag) => tag.startsWith("wcag") || tag === "best-practice").join(", ");
      const nodes = violation.nodes
        .map(
          (node) =>
            `    - ${node.target.join(" ")}\n      ${node.failureSummary?.replace(/\n/g, "\n      ") ?? ""}\n      ${node.html}`
        )
        .join("\n");
      return `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help} (${wcag})\n  ${violation.helpUrl}\n${nodes}`;
    })
    .join("\n\n");
}

export async function expectNoAxeViolations(
  node: Element | Document = document,
  options: AxeScanOptions = {}
): Promise<void> {
  const results = await runAxe(node, options);
  if (results.violations.length > 0) {
    throw new Error(
      `axe found ${results.violations.length} accessibility violation(s):\n\n${formatAxeViolations(results.violations)}`
    );
  }
}
