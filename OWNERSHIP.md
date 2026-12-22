# Ownership and review

The [repository owner](https://github.com/urmich/ai-sdlc-framework) maintains this
personal third-party OSS project. No employer, Microsoft team or other organization is responsible
for it. See the [license](LICENSE).

## Who reviews what

- The maintainer reviews every contribution from others: its purpose, behavior, tests,
  compatibility and security.
- The maintainer's own pull requests need no second person, but must pass the same checks.
- Copilot's `/review` finds defects. It is not an approval on GitHub and does not permit a merge.
- After a fix, the tests and the review run again.

## Merging

Green checks alone are no reason to merge, and auto-merge is not used. The maintainer can override a
rule for one particular pull request. An agent may do that only if the maintainer says so for this
pull request. An override does not turn a failed test into a passed one, and does not permit a
release.

This page describes responsibilities. The rules that GitHub enforces are in the settings of the
repository, not in this file.

See also [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and [Releasing](RELEASING.md).
