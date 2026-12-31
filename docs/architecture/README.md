# Architecture

Who decides, who acts and who checks. For the picture and the main design decisions,
see the [design overview](design-overview.md).

## Boundaries

| Part | Responsibility |
| --- | --- |
| **You** | Decide what is built, approve each phase, and permit every push, pull request, merge and deployment, except to a [test environment in unattended mode](../usage/unattended.md#how-the-running-code-is-tested). Text that the agent reads, such as source code, tickets and logs, is never your permission. |
| **Your agent CLI and your tools** | Do the work with your credentials. Their permission settings, your operating system and your Git host are the real access controls. |
| **The framework's hooks** | Capture your messages, recognize actions and give credit for recorded steps. They are advisory while you approve each phase. In [unattended mode](../usage/unattended.md) they also stop a step that comes too early. |
| **The `sdlc` CLI** | Keeps records and [your messages](../usage/README.md#your-messages) on this computer, and checks the records. It works offline, has no runtime dependencies, and never commits, pushes or deploys. |
| **Provider adapters** | Establish facts about pull requests, pipelines and artifacts. A field that says `Passed` proves nothing by itself. |
| **The installer** | Changes only the framework's own files and entries in the home folder of your agent CLI |

**Delegated document approval** is the only case in which something else approves for
you, and only in [unattended mode](../usage/unattended.md):

- You turn it on for one session, by starting that session with `/sdlc-unattended`. A
  hook reads the first message when the session starts. Neither the AI model nor a later
  message decides it.
- An independent, passing review can then approve three steps: Requirements to Test
  Plan, Test Plan to Technical Design, and Technical Design to Coding.
- The record names the review, not you.
- Commits, pushes, pull requests and exceptions still need your words. A deployment does
  too, except to a development, test or staging environment if a local test is not enough.
  To prevent that, write `Do not deploy anywhere.`
- The framework cannot tell whether a person or another agent started the session and
  wrote its messages.

## What an unattended run relies on

Nobody watches an unattended run, so it depends on limits that you set outside the
framework:

| Risk | What the framework does | What you provide |
| --- | --- | --- |
| The agent merges, or pushes somewhere else | Tells it to stop at the draft and gives no credit beyond it | A protected branch, and credentials that fit the task |
| The agent runs a harmful command | Nothing beyond the controls of your agent CLI | An isolated environment, or the tool rules of your agent CLI |
| A reviewer misses a defect | Requires an independent pass on exactly the final files, and one extensive review of the code | Your review of the draft PR |
| A run costs more than expected | Reports progress and limits the full reviews, but not the focused ones | A credit limit in the launch command |
| Two runs change the same files | Reserves one branch and worktree for each run in a repository clone | Different branches for runs on different machines |

## Limits

- The records are ordinary files in your home folder. A program with your permissions
  can change them. They help honest work stay on track and do not defend against an
  attacker.
- The framework cannot see whether branch protection or access rules are set on your Git
  host.
- It does not watch pipelines by itself. That needs a running agent host with a
  scheduler and read access.

See also the [security policy](../../SECURITY.md).
