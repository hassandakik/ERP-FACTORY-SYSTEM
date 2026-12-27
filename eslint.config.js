import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import unusedImports from "eslint-plugin-unused-imports";
import configPrettier from "eslint-config-prettier";

// dangerouslySetInnerHTML parses its input as HTML, so a single hostile string
// can break out of its element (XSS). Inline styles must go through <SafeStyle>
// (text children = inert text node) instead.
const noDangerouslySetInnerHTML = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message:
    "Do not use dangerouslySetInnerHTML. Render inline CSS with <SafeStyle css={...}/> from @/components/SafeStyle instead.",
};

// A click handler on a non-interactive element cannot be reached with the
// keyboard. Use a <button type="button">, spread activationProps(onActivate)
// from @/lib/keyboardActivation (Enter/Space + focus), or — for a wrapper that
// only stops clicks reaching a clickable row — <StopRowActivation> from
// @/components/StopRowActivation.
const noClickOnlyStaticElement = {
  selector:
    "JSXOpeningElement[name.name=/^(div|span|tr|td|li|p|label|section|article|img)$/]:has(> JSXAttribute[name.name='onClick']):not(:has(> JSXAttribute[name.name='onKeyDown']))",
  message:
    'onClick on a non-interactive element is not keyboard accessible. Use <button type="button">, spread activationProps(onActivate) from @/lib/keyboardActivation, or wrap inner controls in <StopRowActivation> from @/components/StopRowActivation instead of a stopPropagation-only onClick.',
};

// Every tab bar uses the shared component in @/components/ui/tabs, which owns the blue style,
// the phone/tablet layouts and the "More" overflow. Restyling a tab or building a tablist by hand
// brings back the per-page drift (purple pills, sideways-scrolling strips) it replaced.
const sharedTabsOnly = [
  {
    selector: "JSXOpeningElement[name.name=/^(TabsTrigger|PillTabButton)$/] > JSXAttribute[name.name='className']",
    message:
      "Do not style tabs per page. TabsTrigger/PillTabButton take their look from @/components/ui/tabs; put layout classes on TabsList or a wrapper instead.",
  },
  {
    selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='role'][value.value='tablist']",
    message:
      "Do not build a tablist by hand. Use <TabsList> with <TabsTrigger> (or <PillTabButton>) from @/components/ui/tabs so the bar gets the shared style, phone layout and More menu.",
  },
  // Shared design guards (blue theme): colours come from theme tokens, not literals.
  {
    selector:
      ":matches(Literal[value=/-\\[#[0-9a-fA-F]{3,8}\\]/], TemplateElement[value.raw=/-\\[#[0-9a-fA-F]{3,8}\\]/])",
    message:
      "Do not hard-code hex colours in classes (e.g. bg-[#14152e]). Use theme tokens such as bg-card, bg-muted, text-foreground, text-primary or border-border so light/dark and the blue theme apply.",
  },
  {
    selector:
      ":matches(Literal[value=/(^|[\\s:])(from|via|to)-(emerald|teal|cyan|pink|rose|orange|fuchsia|lime|violet|purple|indigo|sky)-\\d/], TemplateElement[value.raw=/(^|[\\s:])(from|via|to)-(emerald|teal|cyan|pink|rose|orange|fuchsia|lime|violet|purple|indigo|sky)-\\d/])",
    message:
      "Do not add decorative non-blue gradients. Use a flat theme surface (bg-card, bg-muted, bg-primary/10) or StatCard/Badge tones for meaning.",
  },
  {
    selector:
      "JSXOpeningElement[name.name='Badge'] > JSXAttribute[name.name='className'] :matches(Literal[value=/(^|[\\s:])(bg|text|border)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d/], TemplateElement[value.raw=/(^|[\\s:])(bg|text|border)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d/])",
    message:
      'Do not hand-colour badges. Use <Badge variant="success|warning|info|destructive|muted"> (or <StatusBadge>) so status colours stay consistent.',
  },
  {
    selector: "JSXOpeningElement[name.name='ToggleGroupItem'] > JSXAttribute[name.name='className']",
    message:
      "Do not style toggle items per page. ToggleGroupItem takes its look from @/components/ui/toggle-group; put layout classes on ToggleGroup.",
  },
];

// Client .tsx files that a later block gives their own no-restricted-syntax
// list must repeat noClickOnlyStaticElement there, since a later list replaces
// this one for those files.
const clientTsxFiles = ["client/src/**/*.tsx"];
const clientTsxTestFiles = ["client/src/**/*.test.tsx"];

// Node's globals, for the scripts/*.mjs block (no `globals` package is installed).
const nodeGlobals = Object.fromEntries(
  [
    "AbortController",
    "AbortSignal",
    "Blob",
    "Buffer",
    "EventTarget",
    "FormData",
    "Headers",
    "MessageChannel",
    "Request",
    "Response",
    "TextDecoder",
    "TextEncoder",
    "URL",
    "URLSearchParams",
    "clearImmediate",
    "clearInterval",
    "clearTimeout",
    "console",
    "crypto",
    "fetch",
    "global",
    "globalThis",
    "performance",
    "process",
    "queueMicrotask",
    "setImmediate",
    "setInterval",
    "setTimeout",
    "structuredClone",
    // Browser names used inside Playwright page.evaluate() callbacks, which
    // run in the page rather than in Node.
    "CSS",
    "CustomEvent",
    "Element",
    "Event",
    "HTMLAnchorElement",
    "HTMLButtonElement",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLSelectElement",
    "HTMLTextAreaElement",
    "caches",
    "document",
    "getComputedStyle",
    "history",
    "indexedDB",
    "innerHeight",
    "innerWidth",
    "localStorage",
    "location",
    "matchMedia",
    "navigator",
    "requestAnimationFrame",
    "window",
  ].map((name) => [name, "readonly"])
);

export default tseslint.config(
  {
    // Warnings are not a separate tier here: every rule is an error. Inline
    // configuration is off entirely: an eslint-disable (or any other
    // /* eslint */) comment has no effect and is itself reported, so a rule
    // cannot be suppressed at a call site — fix the code instead.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
  },
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "build/**",
      "artifacts/**",
      "drizzle.config.ts",
      "vite.config.ts",
      "server/vite.ts",
      "postcss.config.js",
      "capacitor.config.ts",
      "scripts/**/*.{js,cjs,ts,sh,sql}",
      "*.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      "react-hooks": reactHooks,
      "unused-imports": unusedImports,
    },
    rules: {
      // Keep the repository's established React Hooks contract explicit. Newer
      // eslint-plugin-react-hooks releases add React Compiler rules to the
      // recommended preset; enabling those is a separate source-migration lane.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",

      // ── Enabled tightening (formerly disabled) ─────────────────────────────
      // These are cheap to satisfy and were switched back on after the existing
      // violations were removed. Each is a hard error so new ones fail lint.
      // Every compiler-suppression directive is forbidden, including
      // @ts-expect-error with a description (the preset default allows that).
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true, "ts-check": false },
      ],
      "@typescript-eslint/no-wrapper-object-types": "error",
      "@typescript-eslint/no-empty-interface": "error",
      "@typescript-eslint/no-empty-object-type": "error",
      "@typescript-eslint/no-unsafe-function-type": "error",
      // ESM throughout: import Node builtins and packages statically. The
      // server bundle's require shim (scripts/build-server.mjs) exists only for
      // bundled CommonJS dependencies, not for application code.
      "@typescript-eslint/no-require-imports": "error",
      // A deliberate no-op says why inside its body (a context default before
      // its provider mounts, a best-effort call whose failure is safe to drop);
      // a test stub uses vi.fn() or `() => undefined`.
      "@typescript-eslint/no-empty-function": "error",
      // See noDangerouslySetInnerHTML above.
      "no-restricted-syntax": ["error", noDangerouslySetInnerHTML],

      // Type escapes are forbidden outright; scripts/audit-type-escapes.mjs
      // holds the same rule over files ESLint ignores.
      "@typescript-eslint/no-explicit-any": "error",
      // Logging goes through a sink: server/lib/logger.ts on the server,
      // server/runtime/runtimeConsole.mjs for the preloaded runtime modules,
      // client/src/lib/clientLog.ts in the browser. Command-line entrypoints
      // print through server/lib/cliOutput.ts or tests/e2e/cliOutput.mjs.
      // Only those sinks (and repository scripts, which are CLIs) use console.
      "no-console": "error",
      // `x!` only silences the compiler. Handle the missing case, or assert a
      // real invariant with defined() from shared/defined.ts, which names what
      // was missing instead of failing later with an unrelated TypeError.
      "@typescript-eslint/no-non-null-assertion": "error",

      // ── Deliberately disabled, with a reason per rule ──────────────────────
      // unused-imports/no-unused-vars below replaces the base rule to avoid duplicate reports.
      "@typescript-eslint/no-unused-vars": "off",
      // `no-undef` does not understand TypeScript types and interfaces; the
      // type-checker (npm run check) is the enforcement lane for undefined names.
      "no-undef": "off",

      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "error",
        {
          args: "after-used",
          // Unused parameters and caught errors may be marked with a leading
          // underscore. Local variables may not: a `_` prefix used to hide dead
          // code instead of deleting it (see docs/engineering/dead-code-prevention.md).
          // Keys omitted from a rest object stay allowed via ignoreRestSiblings.
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
      "@typescript-eslint/no-unused-expressions": ["error", { allowShortCircuit: true, allowTernary: true }],
      "no-case-declarations": "error",
      "no-empty": "error",
      "no-useless-escape": "error",
      "prefer-const": "error",
      "no-var": "error",
      "preserve-caught-error": "error",
      "no-useless-assignment": "error",
      "no-control-regex": "error",
      "no-extra-boolean-cast": "error",
    },
  },
  {
    // Keyboard access for click handlers on non-interactive elements (see
    // noClickOnlyStaticElement above). This list replaces the general one for
    // client .tsx files, so it repeats the dangerouslySetInnerHTML entry.
    files: clientTsxFiles,
    ignores: clientTsxTestFiles,
    rules: {
      "no-restricted-syntax": ["error", noDangerouslySetInnerHTML, noClickOnlyStaticElement, ...sharedTabsOnly],
    },
  },
  {
    // The shared tab component is the one place that renders the tablist itself.
    files: ["client/src/components/ui/tabs.tsx"],
    rules: {
      "no-restricted-syntax": ["error", noDangerouslySetInnerHTML, noClickOnlyStaticElement],
    },
  },
  {
    // Report arithmetic in these money reports stays in decimal helpers. The
    // block replaces the general no-restricted-syntax list for these files, so
    // it repeats the dangerouslySetInnerHTML entry.
    files: [
      "server/routes/factory/bale-exports/daily-report.ts",
      "server/services/stats/netProfitRentalSection.ts",
      "server/routes/stats/netProfitStockSection.ts",
      "server/routes/stats/statsDataRoutes.ts",
      "server/routes/stats/statsReportsRoutes.ts",
      "server/routes/stats/statsSalesRoutes.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDangerouslySetInnerHTML,
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message: "Report arithmetic must not use binary floats; parse money with the decimal helpers.",
        },
        {
          selector: "MemberExpression[object.name='Number'][property.name='EPSILON']",
          message: "Report arithmetic must not compare with Number.EPSILON; use the decimal helpers.",
        },
        {
          selector:
            "CallExpression[callee.object.name='Math'][callee.property.name='round'] :matches(Literal[value=100], Literal[value=1000], Literal[value=1000000])",
          message: "Report arithmetic must not round with Math.round scaling; use the decimal helpers.",
        },
      ],
    },
  },
  {
    // Live pages poll only as a visible-tab fallback (Performance Wave 1 request
    // churn): a background tab must not keep fetching. These pages already use
    // visibleTabInterval from @/lib/queryPolicies; a fixed interval would poll
    // hidden tabs again. The block replaces the general and client .tsx
    // no-restricted-syntax lists for these files, so it repeats their entries.
    files: [
      "client/src/pages/ConflictCenter.tsx",
      "client/src/pages/dashboard/useDashboardData.ts",
      "client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchBatchDetailStateAndAddRideDialog.tsx",
      "client/src/pages/factory/factorycontainerloadingscan/useProformaComparison.ts",
      "client/src/pages/factory/factoryfinancialsnapshot/useFactoryFinancialSnapshotData.ts",
      "client/src/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState.tsx",
      "client/src/pages/factory/factoryinvoiceloadingscan/useFactoryInvoiceLoadingScanData.ts",
      "client/src/pages/factory/useFactoryNetPositionState.ts",
      "client/src/pages/factory/pendingloadings/useFactoryPendingLoadingsData.ts",
      "client/src/pages/factory/priority-scan/useFactoryPriorityScanSession.ts",
      "client/src/pages/factory/bale-stock-entry/useGroundScanState.tsx",
      "client/src/pages/factory/pendingloadings/usePriorityScanLoadingControlState.ts",
      "client/src/pages/pos/hooks/usePosQueries.ts",
      "client/src/pages/settings/ActiveUsersSection.tsx",
      "client/src/pages/settings/ExportCenter.tsx",
      "client/src/pages/settings/useScreenFeedDialogState.ts",
      "client/src/pages/transactionjournal/useTransactionJournalEntries.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDangerouslySetInnerHTML,
        noClickOnlyStaticElement,
        ...sharedTabsOnly,
        {
          selector:
            "Property[key.name='refetchInterval'] > :matches(Literal[raw=/^[0-9]/], BinaryExpression, ConditionalExpression > Literal[raw=/^[0-9]/])",
          message: "Poll live pages with visibleTabInterval(ms) so hidden tabs stop fetching; never a fixed interval.",
        },
      ],
    },
  },
  {
    // Route composition roots only wire focused registrars together: no route
    // handlers, no database access and no transactions of their own.
    files: [
      "server/routes.ts",
      "server/routes/inventory/inventoryRoutes.ts",
      "server/routes/customerRoutes.ts",
      "server/routes/auth/authRoutes.ts",
      "server/routes/reports/reportsRoutes.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDangerouslySetInnerHTML,
        {
          selector:
            "CallExpression[callee.object.name='app'][callee.property.name=/^(get|post|put|patch|delete|all|use)$/]",
          message: "Composition roots register focused route modules; define the route in its own module.",
        },
        {
          selector: "MemberExpression[property.name='transaction']",
          message: "Composition roots do not open transactions; move the work into a service.",
        },
      ],
    },
  },
  {
    files: ["server/routes.ts"],
    rules: { "max-lines": ["error", { max: 30, skipBlankLines: false, skipComments: false }] },
  },
  {
    // Transport-only route modules reach data through their service, never the
    // database, storage layer, schema tables or the ORM directly.
    files: [
      "server/routes.ts",
      "server/routes/inventory/inventoryRoutes.ts",
      "server/routes/customerRoutes.ts",
      "server/routes/auth/authRoutes.ts",
      "server/routes/reports/reportsRoutes.ts",
      "server/routes/supplierRoutes.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/db", "**/storage", "@shared/schema", "@shared/schema/*", "drizzle-orm", "drizzle-orm/*"],
              message: "Route transport modules call their service instead of the database layer.",
            },
          ],
        },
      ],
    },
  },
  {
    // Pages migrated to the shared ERP core import it once per file (formerly
    // pinned by a source-text test).
    files: [
      "client/src/pages/parties-hub/Customers.tsx",
      "client/src/pages/parties-hub/CompanyCustomers*.tsx",
      "client/src/pages/parties-hub/useCompanyCustomers*.{ts,tsx}",
      "client/src/pages/suppliers/Suppliers*.tsx",
      "client/src/pages/suppliers/useSuppliersState.tsx",
      "client/src/pages/stock-in-sales-report/StockInSalesReport*.{ts,tsx}",
      "client/src/pages/item-market-analysis/ItemMarketAnalysis.tsx",
    ],
    rules: {
      // This list replaces the general and client .tsx no-restricted-syntax
      // lists for these files, so it repeats their entries.
      "no-restricted-syntax": [
        "error",
        noDangerouslySetInnerHTML,
        noClickOnlyStaticElement,
        ...sharedTabsOnly,
        {
          selector: "ImportDeclaration[source.value='@/erp-core'] ~ ImportDeclaration[source.value='@/erp-core']",
          message: "Import the shared ERP core once per file.",
        },
      ],
    },
  },
  {
    // The log sinks named at the no-console rule above.
    files: ["server/lib/logger.ts", "server/runtime/runtimeConsole.mjs", "client/src/lib/clientLog.ts"],
    rules: { "no-console": "off" },
  },
  {
    // Repository scripts are command-line programs whose console output is
    // their interface.
    files: ["scripts/**/*.mjs"],
    rules: { "no-console": "off" },
  },
  {
    // Repository scripts (gates, migrations, repairs) and the tests' plain Node
    // ESM helpers get the same rules as the application, plus no-undef: without
    // a type checker behind them, an undefined name is only caught here.
    files: ["scripts/**/*.mjs", "tests/**/*.mjs"],
    languageOptions: { globals: nodeGlobals },
    rules: {
      "no-undef": "error",
      // Script functions named use*() are not React hooks.
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/exhaustive-deps": "off",
    },
  },
  configPrettier
);
