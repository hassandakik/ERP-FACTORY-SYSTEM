# Release notes

Every pull request adds **one** new file here. Do not pick a version number: the build works it out from these files, in the order they were merged.

```bash
npm run release:note -- patch "What changed, in words a user understands."
```

Use `patch` for fixes and maintenance, `minor` for new features and `major` for breaking changes. Add more quoted sentences for more notes. Never edit or delete a note that is already on `main`, and do not edit `client/src/lib/releaseHistory.json`.

`npm run release:version` shows the version of the current checkout.

When this folder gets long, run `npm run release:fold` on an up-to-date branch and open a pull request with only that change. It moves the merged notes into `client/src/lib/releaseHistory.json` and keeps their numbers.

The mandatory local `npm run guard:agent` validates the note before push even when hosted CI is deferred. The hourly read-only Repository Maintenance audit detects merged PRs with missing or invalid notes; review and reconcile each by PR number before adding a backfill. Do not add a duplicate note or change a version already assigned.

## Automatic protection without CI

The build also replays main's first-parent landing order from the fixed
`ledger-anchor.txt` snapshot. An explicit note keeps its requested semantic
bump. If a merged change has no note (e.g. CI was skipped), the build adds a
patch entry using the actual merge title and PR number, or short commit ID
when that number is absent. This is a generated history entry, not another
commit or a GitHub Actions job. Use normal or squash PR merges; Git does not
preserve a per-PR boundary for a multi-commit rebase, so those individual
landings get patch entries rather than disappearing. A deliberate notes-only
fold compacts the same history without changing the version.

The first anchor line is the preserved pre-automation snapshot; the second is
the earliest commit needed to order that snapshot's unnumbered notes. The
build retrieves missing history from the checkout's origin as needed and fails
with an actionable error if that history cannot be verified. Do not move the
anchor or hand-edit older history. Build from Git, not an unversioned source
archive. Review and publish the historical gaps before the anchor separately;
the automated ledger must not double-count changes already represented.

The version and release text come from one build snapshot. The fetched release
history is checked against the installed build's exact commit and version and
is not cached across deploys. A stale tab must reload instead of showing the
wrong notes under a new version.
