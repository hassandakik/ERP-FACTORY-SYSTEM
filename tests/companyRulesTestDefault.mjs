// Backend suites run with the special rules the live companies carry (migration
// 0135), so their figures stay the owner's. A suite about a new company calls
// useNoCompanyRules() from helpers/companyRulesFixture.
import { useLiveCompanyRules } from "./helpers/companyRulesFixture";

useLiveCompanyRules();
