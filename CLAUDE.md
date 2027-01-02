# Claude repository instructions

@AGENTS.md

The release versioning and repository governance rules in AGENTS.md are mandatory. Add one release note file to every PR and do not choose a version number.

The mandatory fast architecture and release guard in AGENTS.md also applies when hosted CI is skipped. Run it before publishing any committed candidate; it is part of normal preflight.

## Merging

The repository owner gave Claude standing approval on 2027-01-01 to merge its own pull requests without asking each time. It applies when Claude opened the pull request for work the owner asked for and, on its newest commit:

- every check has finished and passed, or was skipped by the workflow itself;
- there is no conflict with `main` and no open review comment.

Mark the pull request ready, squash-merge that exact commit, then tell the owner. This does not cover other people's pull requests, a failing or missing check, direct pushes to `main`, or changes to branch protection. Ask first for those.
