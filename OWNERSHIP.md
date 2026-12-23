# Ownership and review

The [repository owner](https://github.com/urmich/ai-sdlc-framework) maintains this
personal third-party OSS project. No employer, Microsoft team or other organization is responsible
for it. See the [license](LICENSE).

## Who reviews what

- The maintainer reviews every contribution from others: its purpose, behavior, tests,
  compatibility and security.
- The maintainer's own pull requests need no second person, but must pass the same checks.
- The built-in review of an agent CLI finds defects. It is not an approval on GitHub and does not
  permit a merge.
- After a fix, the tests and the review run again.

## Merging

GitHub enforces these rules for `main`:

- The checks passed for the last version, and all conversations are resolved. Nobody can bypass
  this, also not the maintainer.
- The maintainer approved the last version. GitHub lets nobody approve their own pull request, so the
  maintainer uses GitHub's bypass of this one rule to merge their own.

Green checks alone are no reason to merge, and auto-merge is not used. An agent may merge only if the
maintainer says so for this particular pull request.

The rules are in
[`.github/rulesets`](https://github.com/urmich/ai-sdlc-framework/tree/main/.github/rulesets). A file
alone enforces nothing: the active rules are in the settings of the repository.

See also [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and [Releasing](RELEASING.md).
