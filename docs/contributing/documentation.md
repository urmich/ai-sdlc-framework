# Documentation

## Where things go

| Content | Place |
| --- | --- |
| Pages for readers | `docs/<topic>/`, with a `README.md` in each topic |
| Requirements, Test Plan and Technical Design of a feature | `docs/sdlc/<feature>/requirements.md`, `test-plan.md` and `technical-design.md` |
| Notes for people who change this repository with an agent | `AGENTS.md` and `.github/testing-policy.md` |
| What changed for users | `CHANGELOG.md` |

The npm package and the installed copy contain the pages for readers. They do not contain
`docs/sdlc`, `AGENTS.md` or `.github`. To link to one of those from a reader page, use its full
GitHub address.

## Writing

- Say first what the reader gets or has to do. Then explain.
- Use one name for one thing, and short sentences.
- Show the shortest command that works. Run it before you publish it.
- Describe the current behavior. Work logs, dates and results of test runs do not belong in reader
  pages.
- State a limit plainly, once, where the reader meets it.
- Do not name the current framework version, because the page outlives it. Link to
  [Releases](https://github.com/urmich/ai-sdlc-framework/releases) or use `@latest`. The first
  version that has something stays true, so you can name that one.

## Text for one agent CLI

An installation contains the text for its own agent CLI only. In a page for all readers, say
"the agent" or "your agent CLI". Put what only one CLI needs into a part of its own: a line
`<!-- for NAME -->` before it and a line `<!-- end -->` after it. NAME is the `id` of the CLI's
adapter in `src/`, or `repository` for text that helps to choose a CLI and is not installed.

GitHub and npm show all parts. A test fails if an installed page mentions another CLI.

Whatever a page says for one CLI, it says for the others too, or it states the limit.

<!-- for repository -->
Use the full names where a reader chooses a CLI or meets it first: *GitHub Copilot CLI* and
*Claude Code CLI*. After that, *Copilot* and *Claude Code* are enough.
<!-- end -->

## What the check verifies

```sh
node scripts/check-docs.mjs
```

- Links to files, headings and images exist, with the same upper and lower case. This includes
  full GitHub addresses of files in this repository.
- Every topic can be reached from the main README.
- Reader pages do not link to files that are not shipped.
- The *Package facts* under [Releases](../releases/README.md#package-facts) match `package.json` and the archives.
- No page names an old version or claims more than the packages contain.
- Each feature in `docs/sdlc` has exactly its three documents.

HTML links and images are not supported. External addresses are not opened. The installer runs
the same link check and refuses a package with a broken guide.

The check cannot tell whether a page is clear or true. Read it as a new user would.

## Moved documents

Older commits, issues and approvals name earlier paths:

| Earlier path | Current path |
| --- | --- |
| `docs/requirements.md`, `docs/test-plan.md`, `docs/technical-design.md` | `docs/sdlc/core-framework/` |
| `docs/github-integration/`, `docs/repository-evidence/`, `docs/test-performance/` | `docs/sdlc/`, same folder name |
| `docs/cli.md` | `docs/reference/cli.md` |
| `docs/design-overview.md` | `docs/architecture/design-overview.md` |
| `docs/provider-adapters.md`, `docs/github-adapters.md` | `docs/integrations/`, same file name |
| `docs/ado-acceptance-test.md` | `docs/integrations/azure-devops.md` |
| `docs/release-ci.md` | `docs/releases/release-ci.md` |

If you move a document that a work item uses, register the new path with
`sdlc artifact register`. Do not edit the manifest or the records by hand.

## FR-054 adopted and deferred

The requirement
[FR-054](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/core-framework/requirements.md#fr-054---publish-transparent-security-and-governance-evidence)
describes a full security and governance program. The project has adopted a part of it. This table
says which:

| Conditions | Status |
| --- | --- |
| AC-054.1, AC-054.3 | **Adopted**: Clear identity of this independent project, and guides for contributing, conduct, support, ownership, releases and changes. |
| AC-054.2 | **Adopted**: A security policy with a private reporting form and honest limits on response times. |
| AC-054.7, AC-054.10 | **Adopted**: Documented trust boundaries, and no claim of approval by any institution. |
| AC-054.4, AC-054.5, AC-054.6, AC-054.11, AC-054.12, AC-054.13, AC-054.14, AC-054.15 | **Deferred**: The broader dependency-maintenance, software bill of materials, CodeQL, security scanning, account controls and regular triage. |
| AC-054.8, AC-054.16, AC-054.17, AC-054.18 | **Scoped**: The trust controls of pull requests and releases, as described under [Releases](../releases/README.md). Settings on GitHub are not verified here. |
| AC-054.9, AC-054.19 | **Reporting-only**: Each control is reported separately. There is no compliance program or overall score. |
