import { PageHeader, type PageHeaderProps } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";

/** The heading of the redesigned pages: the shared page header without its side bar and rule. */
export function QuietPageHeader(props: PageHeaderProps) {
  return (
    <div className={QUIET_HEADER_CLASS}>
      <PageHeader {...props} />
    </div>
  );
}
