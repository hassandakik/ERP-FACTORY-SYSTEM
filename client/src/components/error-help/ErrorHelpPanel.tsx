/**
 * The help behind the "i" on an error: what happened, the records involved, why,
 * the steps to fix it, a button to the record, and details to send to support.
 */
import { useMemo, useState } from "react";
import type { ErrorFact, ErrorFactKey } from "@shared/errorFacts";
import { Button } from "@/components/ui/button";
import { errorHelpCatalog, type ErrorHelpMessageKey } from "@/i18n/catalog/error-help";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { describeError, supportDetails, type ErrorAction } from "@/lib/error-help/describeError";
import type { RecentApiError } from "@/lib/error-help/recentApiErrors";
import { voidAsync } from "@/lib/voidAsync";

interface ErrorHelpPanelProps {
  text: string;
  error: RecentApiError | undefined;
  shownAt: number;
}

const factLabel = (key: ErrorFactKey): ErrorHelpMessageKey => `errorHelp.fact.${key}`;

function Facts({ title, facts }: { title: string; facts: ErrorFact[] }) {
  const { t } = useModuleTranslation(errorHelpCatalog);
  if (facts.length === 0) return null;
  return (
    <section>
      <h4 className="font-semibold">{title}</h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3">
        {facts.map(({ key, value }) => (
          <div key={`${key}-${value}`} className="contents">
            <dt className="opacity-80">{t(factLabel(key))}</dt>
            <dd className="break-all font-medium" data-no-translate>
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ActionButton({ action }: { action: ErrorAction }) {
  const { t } = useModuleTranslation(errorHelpCatalog);
  const label = t(action.label, action.params);
  if (!action.href) {
    return (
      <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
        {label}
      </Button>
    );
  }
  // A new tab keeps the unsaved work on this page.
  return (
    <Button size="sm" variant="secondary" asChild>
      <a href={action.href} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
    </Button>
  );
}

function CopyButton({ details }: { details: string }) {
  const { t } = useModuleTranslation(errorHelpCatalog);
  const [label, setLabel] = useState<ErrorHelpMessageKey>("errorHelp.copy");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(details);
      setLabel("errorHelp.copied");
    } catch {
      setLabel("errorHelp.copyFailed");
    }
  };
  return (
    <Button size="sm" variant="secondary" onClick={voidAsync(copy)} data-testid="button-copy-error-details">
      {t(label)}
    </Button>
  );
}

export function ErrorHelpPanel({ text, error, shownAt }: ErrorHelpPanelProps) {
  const { t } = useModuleTranslation(errorHelpCatalog);
  const page = window.location.pathname;
  const description = useMemo(() => describeError(text, error, page), [text, error, page]);
  const details = supportDetails(description, error, page, shownAt);

  return (
    <div className="space-y-3 text-start text-sm" data-testid="error-help-panel">
      {!text.includes(description.message) && (
        <section>
          <h4 className="font-semibold">{t("errorHelp.happened")}</h4>
          <p className="wrap-break-word">{description.message}</p>
        </section>
      )}
      <Facts title={t("errorHelp.records")} facts={description.facts} />
      <Facts title={t("errorHelp.sent")} facts={description.submitted} />
      <section>
        <h4 className="font-semibold">{t("errorHelp.why")}</h4>
        <p>{t(description.why)}</p>
      </section>
      <section>
        <h4 className="font-semibold">{t("errorHelp.fix")}</h4>
        <ol className="list-decimal space-y-1 ps-5">
          {description.steps.map((step) => (
            <li key={step}>{t(step)}</li>
          ))}
        </ol>
      </section>
      <div className="flex flex-wrap gap-2">
        {description.action && <ActionButton action={description.action} />}
        <CopyButton details={details} />
      </div>
      {error?.requestId && (
        <p className="break-all text-xs opacity-80">
          {t("errorHelp.reference")}: <span data-no-translate>{error.requestId}</span>
        </p>
      )}
    </div>
  );
}
