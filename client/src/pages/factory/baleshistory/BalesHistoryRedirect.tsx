import { Redirect } from "wouter";

/** `/factory/bales-history` is the History tab of the Bale Explorer hub, which carries its header and tabs. */
export default function BalesHistoryRedirect() {
  return <Redirect replace to="/factory/bales-hub?tab=history" />;
}
