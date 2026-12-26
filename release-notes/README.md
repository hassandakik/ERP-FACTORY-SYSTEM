# Release notes

Every pull request adds **one** new file here. Do not pick a version number: the build works it out from these files, in the order they were merged.

```bash
npm run release:note -- patch "What changed, in words a user understands."
```

Use `patch` for fixes and maintenance, `minor` for new features and `major` for breaking changes. Add more quoted sentences for more notes. Never edit or delete a note that is already on `main`, and do not edit `client/src/lib/releaseHistory.json`.

`npm run release:version` shows the version of the current checkout.

When this folder gets long, run `npm run release:fold` on an up-to-date branch and open a pull request with only that change. It moves the merged notes into `client/src/lib/releaseHistory.json` and keeps their numbers.
