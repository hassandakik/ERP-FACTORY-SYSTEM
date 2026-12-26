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

Render may supply a detached depth-one checkout. The verified `ledger-checkpoint.data` is an exact snapshot of the numbered history and pending note blob IDs at its stated main commit. If the checkout directly follows that commit, its release delta is verifiable without fetching a parent. For other shallow builds, the ledger fetches the exact checked-out SHA (not a moving branch tip); if origin cannot be deepened, it uses the public canonical repository and then GitHub's immutable commit API. No CI workflow is required. A failed network request never causes numbering by note creation time. The optional `RELEASE_GITHUB_READ_TOKEN` is for rate-limited API recovery only; regular public Git history requires no token. Refresh the checkpoint only from a verified main snapshot, with its original history preserved. See `historical-recovery.md` before recovering old notes again.

## Connectivity outage recovery

The production build tries local history and a bounded exact-SHA fetch (at most one short attempt per remote). When verification is unavailable, it publishes the last reviewed checkpoint with an explicit syncing flag and the actual installed commit, so missing GitHub history cannot block the ERP build. CLI version and history-fold commands remain strict.

On Render main, a background worker starts immediately and retries every five minutes, independently of startup and health checks. It recovers immutable first-parent commits from GitHub, applies the same note/fold rules as the build, and persists verified progress in one existing global system setting. It never rewrites old versions or assigns an unverified version to the installed commit. While disconnected, the release dialog labels the last verified history as syncing; the sidebar and dialog automatically switch together once the exact installed commit has been verified, without a redeploy. Unrelated build failures and Render's initial Git clone are outside this safeguard. The public API works without credentials; an optional existing read-only token can reduce rate-limiting.
