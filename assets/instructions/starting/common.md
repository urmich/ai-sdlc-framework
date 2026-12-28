# Starting instructions

Use these instructions when you start, resume or set up the work on a development task.

## 1. Workspace

- Work in a Git repository on a feature branch or worktree. Local-only work is valid.
  Remote configuration, a push and a PR need the user's authority.
- Keep one unfinished work item per checkout. Select one coordinator for a
  multi-repository request and bind every member separately. Never transfer Coding
  permission across a branch change.
- If the {{HOST}} session starts in a parent folder that is no Git repository, do not ask
  the user to restart it inside the repository. Safe reads, navigation and repository
  bootstrap commands stay available after the development request is captured. Clone or
  initialize the repository with explicit paths, create its feature branch or worktree,
  then run `sdlc init --cwd <repository>`. After binding, use per-command working
  directories or explicit repository paths. Changes stay constrained to the bound member.
- On Windows, keep PowerShell and Command Prompt commands distinct. Do not translate
  quoting or expansion syntax between shells. Treat platform capability gaps in
  `sdlc doctor` as advisories unless they describe a host capability that is really
  missing. For a UNC repository, prefer PowerShell or a direct argument-array tool, because
  cmd does not work there. Never accept the fallback of cmd.exe to the Windows directory as
  verified managed execution.

## 2. Orientation

Before the first dependent change in a new, resumed or compacted session, run
`sdlc resume`, read the relevant authoritative content, then acknowledge its current token
with `sdlc context ack`. Report lost evidence, and reconcile external effects before you
retry them.

`sdlc/cli/work-items.md` describes the commands for work items and documents.

## 3. Documents

- Read the applicable Requirements, Test Plan and design. Keep approved snapshots apart
  from later maintenance.
- For a new canonical Requirements, Test Plan or Technical Design file, first plan and
  register its exact repository path for its stage, create only that document, then finalize
  the registration with its content digest.
- In work with several repositories or documents, assign a stable `artifactId`. Without
  one, the document is the default for that role and repository. Never assume that
  registering one member's document replaces or represents that of another member.
- Maintain in-scope documents automatically and briefly report each logical batch.
- Keep state thin. Use references to canonical documents and evidence, and a meaningful Git
  history, in place of copied conversations, logs or tables of revisions.
- Audit complete, sanitized event trailers in the relevant commits. The framework's CLI
  never commits or pushes. Honor any explicit user instruction not to commit.

## 4. Scope and conflicting rules

- Report unrelated discoveries. To work on them or to document them outside the scope, you
  need the user's explicit instruction for each of the two. Neither implies the other or
  changes the scope. Including something in the scope is a separate decision of the user.
- Apply compatible repository rules before generic defaults. Show contradictions and
  recommend a resolution; do not choose silently.
- Report check verdicts and evidence gaps truthfully. A valid schema does not prove
  understanding, actual provider access or that every tool call was seen by a hook.
