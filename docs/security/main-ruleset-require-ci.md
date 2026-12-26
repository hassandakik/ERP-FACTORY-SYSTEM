# Require CI before merging to main — ruleset change

**Status: drafted, not applied.** The owner applies it, because it changes
how every merge to `main` works. The draft is
[`main-ruleset-draft.json`](main-ruleset-draft.json);
`tests/ci-live-protection.node.test.mjs` checks it against
`config/pr-protection-policy.json` on every pull request.

## Live state, read 2026-12-23

`GET /repos/hassandakik/ERP-FACTORY-SYSTEM/rulesets/24630833` ("Protect
main", active, targets the default branch):

| Rule | Live | Draft |
|---|---|---|
| Block deletion | yes | yes |
| Block force pushes (`non_fast_forward`) | **no** | yes |
| Pull request required | yes, 0 approvals, conversations must be resolved | unchanged |
| Required status checks | **none** | `Check / Build / Lint / Test`, `Security CI`, `Business CI`, strict (branch must be up to date), produced by GitHub Actions only |
| Required deployments | empty list | removed (it required nothing) |
| Bypass actors | none | none |

So today a pull request can be merged while its checks are still running or
failing, and a force push to `main` is not blocked by the ruleset. The
"Protect main and release path" job in `repo-maintenance.yml` already expects
the four rules in the draft and reports drift when they are missing.

The three required contexts are the policy's `requiredContexts`. Each comes
from a workflow that runs on every pull request to `main` with no path
filter (`scripts/verify-pr-protection-policy.mjs` enforces that), so a
required check can never be left pending forever. `integration_id: 15368`
(the GitHub Actions app) means only a GitHub Actions run can satisfy a check:
a commit status posted by anything else with the same name does not count.

## No bypass is needed

The build numbers release notes (see `release-notes/README.md`), so no
workflow pushes to `main`. The former release recovery job needed a bypass
actor to do that and has been removed.

## Applying it

With an account that administers the repository:

```bash
gh api -X PUT repos/hassandakik/ERP-FACTORY-SYSTEM/rulesets/24630833 \
  --input docs/security/main-ruleset-draft.json
```

Then verify the result, not just the settings page:

```bash
gh api repos/hassandakik/ERP-FACTORY-SYSTEM/rules/branches/main \
  --jq '[.[].type] | sort'
# expect: deletion, non_fast_forward, pull_request, required_status_checks
```

and run the maintenance workflow's "Protect main and release path" job (or
wait for its schedule) to confirm it reports no drift.

## Effect on day-to-day work

- A pull request can be merged only after all three checks pass on its
  latest commit.
- With strict checks, a pull request must be up to date with `main` before
  merging. When another pull request merges first, update the branch from
  `main` and let the checks run again.
- Force pushes to `main` are refused.

## Rollback

Restore the previous rules with the same `PUT`, removing the
`required_status_checks` and `non_fast_forward` entries.
Record why in the pull request that changes this document.
