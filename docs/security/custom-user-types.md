# Custom user types

Admins and Developers can create a type under Settings → Users & Permissions for the current company. Assign Normal Users after giving them company membership. Each membership can belong to one type. Save changes once for all members. Removing a member restores their earlier individual and role permissions, which may be broader. Review these before unassigning. Remove members and save before deleting an empty type.

A type supplies explicit values across the individual permission catalog. App access, location, factory page lists, noncatalog controls, and hard role checks remain separate. The assignment applies only while the membership is a Normal User. Returning the same membership to Normal User can reactivate the assignment. Recreating a deleted membership does not inherit the old membership ID.

The existing role-permissions GET and PUT handlers use the session company and reject mismatched company IDs for this editor. The company directory uses a namespaced system setting with row locking and revision checks. Assignment changes, the audit record and company session removal commit together. Caches on other processes expire at their configured TTL.

## Connector scope

Exclude this operation from HMD tools. It administers access to other users and requires interactive administrator review. No new route, connector operation, AI grant or navigation destination is introduced. The existing individual access catalog and refusal rules apply.

## Integration checks before release

Use disposable companies with an Admin and two Normal Users. Give one user separate membership in both companies. Verify that a shared grant and subsequent revocation change both users' menus and guarded requests only in the selected company after login. Check that concurrent stale edits, protected keys, other-company IDs and individual writes during assignment are refused. Verify session deletion, audit history, rollback on failed audit and restoration after unassignment.
