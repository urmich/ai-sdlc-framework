# Design overview

The workflow, the parts and the main decisions, in about five minutes. The full
[Technical Design](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/core-framework/technical-design.md)
has the details.

## What it does

When you ask the agent to change software, the framework leads the work through a fixed
order: agree on the requirements, plan the tests, design, code, test, review. A
question that needs no change is simply answered.

## The workflow

```text
Development request
  -> Requirements -- you approve --> Test Plan
  -- you approve --> Technical Design
  -- you approve --> Coding <-> local tests, unit tests first
  -> built-in code review of the agent CLI
  -- you confirm the review and permit the push, pull request or DEV --> DEV: build, deploy, test
  -- you confirm DEV and permit STAGING --> STAGING: build, deploy, test by the configured owner
  -- you confirm STAGING --> recommendation for PROD (never automatic)

Any fix: local tests again, unit tests first, and a new review.
```

- One answer can confirm a step and permit the next.
- You can skip or reorder steps. The framework warns once and then follows you. It
  records what was skipped and never shows it as done.
- When your repository requires a validated pull request for an environment, that is
  checked before the deployment.
- You can ask for an early draft pull request with only the documents.

In [unattended mode](../usage/unattended.md), independent reviews take the place of
your approvals and of the built-in review, and the run ends at a draft pull request:

```text
/sdlc-unattended + the task, with permission to push and open a draft PR
  -> Requirements -- independent review --> Test Plan
  -- independent review --> Technical Design
  -- independent review, then review of all three documents --> Coding
  -> local tests, unit tests first, and the running code if it can run here
  -> independent code review
  -> test the running code remotely, only if a local test is not equal -> clean up
  -> push and draft PR, if you allowed them -> STOP

A finding:                      fix -> focused review of the changes, until there is none.
All three documents:            again in full, at most three times.
A failed test:                  fix -> local tests -> code review -> the failed test again.
A document changed in Coding:   all changes first -> review of all three -> code review.
```

## The parts

```text
You
  |
Agent CLI: instructions + skills
  |                                      |
Local sdlc CLI <------- hooks ------>  Agent's tools
  |                                      |
Records and evidence                   Git, CI/CD, cloud provider
```

- **Instructions and skills** tell the agent how to work in each phase.
- **Hooks** are small programs that the agent CLI calls when a session starts, a message
  arrives or a tool runs. They capture your decisions and recognize actions.
- **The `sdlc` CLI** keeps the records and checks them. It is offline.
- **The agent's tools** do everything that touches a network, with your credentials.

## The main decisions

1. **Install once.** The framework lives in the home folder of your agent CLI and works in
   every repository. A repository adds its own commands and rules in a small configuration
   file, and those rules win.
2. **The agent reasons, the CLI does the bookkeeping.** Whether a requirement makes
   sense is for a person or a reviewer to judge. Whether it was approved, and in which
   version, is a fact that a program can check.
3. **Keep little state and leave history to Git.** The records point to documents and
   store their digests. Commits carry the decisions that shaped them.
4. **Permission comes from your words.** A decision is tied to the message in which you
   gave it, to the work item and to the exact version. A changed candidate needs a new
   one.
5. **Test and review before publishing.** Local tests are fast and cost nothing. The
   review sees a candidate that already passes them. Every fix repeats both.
6. **Guide you, hold the agent to the order when you are away.** You can override every rule,
   and an unknown command still runs. The framework then gives no credit for it. Only in
   [unattended mode](../usage/unattended.md) it refuses a step that comes too early. Real access control belongs to
   your agent CLI, the operating system and your Git host.
7. **Never repeat an action with an unknown result.** A lost answer does not mean that a
   deployment did not start. The framework looks up the existing run first.
8. **Keep different facts apart.** A code review, a pull request approval, a green
   check, a merge and a deployable artifact each need their own evidence.
9. **Support each system deliberately.** Bash, PowerShell and Command Prompt have
   different rules, and each has its own handling. A platform counts as tested only when
   the tests ran on it.
10. **Work across repositories.** One work item can span several repositories, each with
    its own documents.
11. **The user decides about unattended work, one session at a time.** The first message
    of a session turns it on, and code checks that message, not the AI model. Without a
    clear answer the user approves each step.
12. **One workflow, one adapter for each agent CLI.** The rules and records are the same
    everywhere. What differs, such as hooks, commands and file names, is in the adapter of
    that CLI. An installation is complete by itself and contains only what its own CLI needs.

## When something goes wrong

- **A session ends or is compacted.** The next one reads the records, checks the
  branch, the files and open operations, and continues at the right step. It reports
  what is missing instead of assuming it.
- **A fix changes the candidate.** Older test results and reviews stay in the history
  and no longer count.
- **A pipeline runs for a long time.** The agent polls it every five minutes if its host
  has a scheduler. If the host stops, polling stops, and the framework says so.
- **Records are lost.** Decisions that were committed can be read back from Git. Others
  are gone.

How each rule is tested is in the
[Test Plan](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/core-framework/test-plan.md).
