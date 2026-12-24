# Security training and quarterly privileged-access review

**Status: draft for the owner to adopt.** It names the procedures; the owner
names who runs them and keeps the records.

## Security training

### Who

Everyone with an Admin, Owner or Developer role in any company, everyone who
can merge to `main` or change the hosting settings, and anyone who handles
production data outside the application.

### When

- Before receiving any of the access above.
- Once a year after that.
- After a SEV-1 or SEV-2 incident, for the people it involved, covering what
  the review found.

### Content

1. **Account security:** a unique password from a password manager; two-step
   sign-in (My Settings → Two-step sign-in) and keeping recovery codes
   offline; never sharing accounts.
2. **Phishing and impersonation:** checking the address before signing in;
   never giving a code or recovery code to anyone, including someone who
   claims to be support; how to report a suspicious message.
3. **Data handling:** exporting only what is needed; not sending exports
   through personal email or chat; deleting local copies when done.
4. **Admin duties:** granting the lowest role that does the job; removing
   access the same day someone leaves; what the account security alerts mean
   and what to do about one.
5. **For developers:** secrets stay out of the repository; every change goes
   through a pull request with green required checks; how to report a
   vulnerability; the [incident response plan](incident-response-plan.md).

### Record

Keep a list of who completed training and when, in the private operations
record. That list is the evidence a SOC 2 auditor asks for.

## Quarterly privileged-access review

### Scope

- Users with the Admin, Owner or Developer role in any company.
- Users with per-user permission overrides that grant more than their role.
- GitHub: people with admin or write access to the repository, and the
  bypass list of the `main` ruleset.
- The hosting provider: people who can deploy, change environment variables
  or reach the production database.
- Holders of production secrets (`SESSION_SECRET`, `DATABASE_URL`,
  `TWO_FACTOR_ENCRYPTION_KEY`, AI, payment and messaging keys).

### Steps

1. **Export the current list.** For the application, an Admin runs this on a
   read-only connection:

   ```sql
   SELECT c.name AS company, u.username, ucr.role, u.active
   FROM user_company_roles ucr
   JOIN users u ON u.id = ucr.user_id
   JOIN companies c ON c.id = ucr.company_id
   WHERE ucr.role IN ('Admin', 'Owner', 'Developer')
   ORDER BY c.name, ucr.role, u.username;
   ```

   For GitHub, list the repository's collaborators and the ruleset's bypass
   actors. For the hosting provider, list its team members.
2. **Each company's owner confirms every name** on their list: still needed,
   at the right role. Anyone not confirmed within ten business days is
   lowered to the role they need, or deactivated.
3. **Check the leavers.** Compare the list with people who left or changed
   jobs this quarter. Their access should already be gone. If any remains,
   remove it and treat it as a SEV-3 incident.
4. **Check two-step sign-in.** Once `TWO_FACTOR_ENABLED=1` and
   `TWO_FACTOR_REQUIRED_ROLES` are set, every privileged user must have
   enrolled. Follow up with anyone who has not.
5. **Rotate stale secrets.** Rotate any production secret a former holder
   knew.
6. **Record the review:** the date, who did it, the lists before and after,
   and every change made. Keep it in the private operations record.

### Schedule

In the first two weeks of January, April, July and October. A missed review
is itself a finding for the next one.
