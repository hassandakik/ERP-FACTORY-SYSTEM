# Personnel synchronization pilot (not enabled)

The current ERP accepts authenticated ATTLOG records and heartbeat requests only.
The active Cloudflare Worker was inspected on January 2, 2027 (version 99425152).
It requires its secret URL prefix and matching terminal serial, authenticates
upstream with a bearer credential, permits cdata/getrequest/ping, accepts only
ATTLOG uploads (plus its options handling), and rejects other command responses.
Render request logs confirm successful terminal polling and ATTLOG requests.
A successful heartbeat is not proof that USERINFO or devicecmd is supported. Do not send a USERINFO upsert to a payroll device before completing the
pilot.

## Pilot acceptance

1. Record actual model, firmware, configured protocol, numeric PIN and UTF-8
   name limits. Confirm command polling and command-result forwarding through
   the existing HTTPS authenticated relay, without exposing credentials or
   allowing biometric uploads.
2. Obtain an authenticated, complete, current roster (PINs only for collision
   checks). Confirm that all physical users, including admins and users that
   have never scanned, are represented. The UPLOAD USERINFO protocol can contain
   other personal data; allowlist only PIN and name at the trusted gateway,
   and never persist password, card, templates, or raw request bodies.
3. Use a designated synthetic test user with a newly reserved PIN. A successful
   acknowledgement alone does not establish that the user exists. Query the
   record again to verify its PIN/name, enroll locally, then verify a facial
   attendance event and the firmware's face-only verification code.
4. Verify device restart/reconnect, ambiguous acknowledgement, replay, name
   length, and existing face preservation. Never blindly resend an upsert
   following an ambiguous result: reconcile first. Preserve existing mappings.
5. Only then implement the persisted scoped roster, reservations and command
   queue under existing device authentication and factory administrator
   permissions. All bulk/selected and automatic new-hire sync must use the same
   transaction and unique constraints, retain retired PINs, and scope eligible
   personnel to the selected device's location or explicitly assigned company.
6. Share the device synchronization component between Payroll & Benefits and
   Attendance Devices. Expose pending, confirmed, rejected and enrollment
   evidence states. A previous verified face scan establishes historical
   enrollment evidence only; do not assert live template presence from it.
7. Verify no payroll/accounting changes and no biometric templates leave the
   terminal. Verify the exact deployment and a real test scan before rollout.

The pilot planner and wire encoder are isolated, have no database writes,
and are not connected to the production device poll endpoint. The planner's
candidate PINs must not be treated as durable mappings until reserved.
