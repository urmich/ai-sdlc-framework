# AI SDLC Framework

<!-- for repository -->
For **Claude Code CLI** and **GitHub Copilot CLI**
<!-- end -->

**Catch shaky assumptions and missing context before your agent turns them into code.**

AI coding agents can anchor on an early solution, fill knowledge gaps with
guesses, or miss constraints your team takes for granted. AI SDLC Framework
gives your agent CLI a spec-driven development workflow:
agent skills and hooks help surface assumptions, ask for missing context, and agree on what
"done" means before coding. Those decisions carry into the test plan and code
review, so you can check whether the result solves the right problem and keep
control of delivery decisions.

<!-- for repository -->
| | GitHub Copilot CLI | Claude Code CLI |
| --- | --- | --- |
| Install | `npx ai-sdlc-framework@latest install` | `npx ai-sdlc-framework@latest install --host claude` |
| Start | `copilot -i "<task>"` | `claude "<task>"` |
| [Run unattended](#run-it-unattended) | `copilot --autopilot --yolo -i "/sdlc-unattended"` | `claude --dangerously-skip-permissions "/sdlc-unattended"` |

Use one of them, or [both on one computer](docs/installation/README.md#use-both-on-one-computer).
The framework supports only these two command line tools, and is tested only with them.
<!-- end -->

Keep your existing CI/CD workflow, with integration support for
**GitHub Actions** and **Azure Pipelines**.

[Get started](#runtime-and-installation) · [Explore the docs](docs/README.md) ·
[View releases](https://github.com/urmich/ai-sdlc-framework/releases) ·
[Star on GitHub](https://github.com/urmich/ai-sdlc-framework)

## Why use it?

- **Shorten your time to market.** Move from idea to delivery with a connected
  workflow for planning, coding, validation, and review.
- **Pick up work with context.** Recover requirements, decisions, and recorded
  results instead of reconstructing the project from a conversation.
- **Make “done” something you can inspect.** Connect requirements to tests and
  use actual execution results to assess readiness.
- **Hand off a task and come back to a draft PR.** Let independent reviews
  check the requirements, test plan, design, and code while you do something else.
- **Keep delivery decisions yours.** Choose when to move forward, skip a stage,
  publish a PR, or authorize an environment handoff.

![AI SDLC Framework lifecycle](docs/images/ai-sdlc-framework-overview.svg)

## What you gain

From the first request to the next handoff, give every change a clearer path forward.

| Your advantage | What it looks like in practice |
| --- | --- |
| **Build the right thing sooner.** | Turn a broad request into agreed behavior, edge cases, and a plan to test it before implementation starts. [Plan your work](docs/usage/README.md). |
| **Keep your project's memory.** | Return to saved requirements, decisions, and results when you resume work. Spend less effort piecing together the backstory. [Pick up where you left off](docs/usage/README.md#continue-later). |
| **Put evidence behind “ready to ship.”** | See which requirements have tests, what actually ran, and what still needs attention - so your next step has a basis you can inspect. [Follow the evidence](docs/usage/evidence.md). |
| **Keep review in step with your code.** | Track the built-in review of your agent CLI against the code you validated. When that code changes, the workflow calls for a fresh review. [See the review workflow](docs/reference/cli.md#candidate-review-through-the-built-in-review). |
| **Step away without losing the checks.** | Start a small, well-described task unattended. Five independent reviews stand between your prompt and a draft PR, and merging stays with you. [Run unattended](docs/usage/unattended.md). |
| **Bring the tools you already use.** | Keep your test runners and CI/CD, with integration support for GitHub and Azure DevOps workflows. [Explore integrations](docs/integrations/README.md). |
| **Connect work across repositories.** | Keep related repositories, requirements, and plans together in one coordinated workflow - even when a change spans projects. [See how it fits together](docs/architecture/README.md). |
| **Move forward on your terms.** | Choose when to skip a stage, publish a PR, or authorize an environment handoff. You keep control of consequential decisions. [Explore the workflow](docs/usage/README.md). |

## From request to reviewable work

AI can help write code quickly. Deciding what to build, checking that it works,
and keeping track of why it changed still take engineering discipline.
This framework gives that work a repeatable structure:

**Requirements → Test Plan → Technical Design → Coding → Validation → Review**

For example, ask your agent to add CSV export to a reporting page. The workflow
helps you establish which fields to export and who can access them, plan tests
for quoting and empty results, agree on the design, implement it, and review
the validated candidate. The requirements, decisions, and execution evidence
provide a record to return to for the next change.

Start with a local task. Add provider integrations when your workflow needs them.
You choose your repositories, test runners, and CI/CD; stages can be explicitly
skipped or reordered. See the [workflow guide](docs/usage/README.md).

## Run it unattended

By default you approve each step. For a small, well-described task you can let the agent
work through to a **draft pull request** on its own. Independent reviewers check each
document, then all three together, then the code. Findings and failed tests are fixed,
then tested and reviewed again.

![Unattended mode: the five reviews between a requirement and a draft PR](docs/images/ai-sdlc-framework-unattended.svg)

[Start a session](#start-a-session) with `/sdlc-unattended`, then type your task.

Only that session runs unattended. In every other session you still approve each step.
The agent works in its own branch and worktree, tests the running code, and stops at
the draft PR. Merging and deploying to production stay with you. If a test on this computer
is not enough, the agent can deploy to a development or test environment without asking.
To prevent that, add `Do not deploy anywhere.` to your task. The agent can run any command
your account can, so use an isolated environment and a protected target branch.
The [unattended guide](docs/usage/unattended.md) covers scripts, preparation, limits, and
what to do when a run stops early.

## Workflow and trust

You control delivery decisions. The framework provides instructions, skills,
hooks, and an offline CLI; your agent CLI and your authorized tools perform the work.
Recovery restores project records. Permissions remain with your host and
providers, and production deployment is never automatic. See the
[trust boundaries](docs/architecture/README.md) and
[integration prerequisites](docs/integrations/README.md) for details.

## Runtime and installation

You need your agent CLI, Node.js **22 or later** with npm, and Git, on Windows, macOS or
Linux. Install or update with one command, and check the result with the other.

<!-- for copilot -->
For **GitHub Copilot CLI**:

```sh
npx ai-sdlc-framework@latest install
npx ai-sdlc-framework@latest doctor
```
<!-- end -->

<!-- for claude -->
For the **Claude Code CLI**:

```sh
npx ai-sdlc-framework@latest install --host claude
npx ai-sdlc-framework@latest doctor --host claude
```
<!-- end -->

Restart the agent CLI, so that it loads the new instructions, skills and hooks.
Then try it in a new, empty Git repository:

```text
Add a tiny local-only example that prints hello. First gather the requirements
and explain the observable acceptance conditions. Do not push, open a PR,
install dependencies, change provider settings, or deploy anything.
```

The agent should ask about the requirements before it writes code.
[Getting started](docs/getting-started/README.md) walks through this first task.

The [installation guide](docs/installation/README.md) has the steps for Windows, macOS
and Linux: install, check, update, uninstall and start over, also offline.

This page describes the source, which can be newer than the published version. See
[Releases](https://github.com/urmich/ai-sdlc-framework/releases) and the
[change history](CHANGELOG.md) for what each version contains.

## Start a session

Start your agent CLI in your repository. *Attended* means that you approve each step.
*Unattended* means that independent reviews replace your approvals. The agent then asks for the task.

<!-- for copilot -->
**With GitHub Copilot CLI**

| | From the terminal | In an open window |
| --- | --- | --- |
| Attended | `copilot -i "<task>"` | Type the task, or `/sdlc <task>` |
| Unattended | `copilot --autopilot --yolo -i "/sdlc-unattended"` | `/new`, then `/allow-all`, then Shift+Tab until it shows Autopilot, then `/sdlc-unattended` |
<!-- end -->

<!-- for claude -->
**With the Claude Code CLI**

| | From the terminal | In an open window |
| --- | --- | --- |
| Attended | `claude "<task>"` | Type the task, or `/sdlc <task>` |
| Unattended | `claude --dangerously-skip-permissions "/sdlc-unattended"` | `/clear`, then Shift+Tab until it shows auto mode, then `/sdlc-unattended` |
<!-- end -->

Unattended, the agent can run any command that your account can, so read first
[how to prepare](docs/usage/unattended.md#before-you-start). In an open window, also
[take the permissions back](docs/usage/unattended.md#start-in-an-open-window) afterwards.

## Explore the source

Explore the source and bundled example:

```sh
git clone https://github.com/urmich/ai-sdlc-framework.git
cd ai-sdlc-framework
```

The [calculator example on GitHub](https://github.com/urmich/ai-sdlc-framework/tree/main/test/calculator) shows
a small project's requirements, design, test plan, and framework assessment.
To try your checkout without touching your own home folder, install it into another one, and
start your agent CLI with that folder. In PowerShell, set the variable as the installation
guide shows.

<!-- for copilot -->
With GitHub Copilot CLI:

```sh
node bin/sdlc.mjs install --home "<folder>"
COPILOT_HOME="<folder>" copilot
```
<!-- end -->

<!-- for claude -->
With the Claude Code CLI:

```sh
node bin/sdlc.mjs install --host claude --home "<folder>"
CLAUDE_CONFIG_DIR="<folder>" claude
```
<!-- end -->

## Contributing

- **Star the repository** if this is a workflow you want to follow and help
  others discover.
- **Try one small task** and [share what worked or got in your way](https://github.com/urmich/ai-sdlc-framework/issues).
- **Contribute a focused improvement** to the docs, examples, or implementation.
  Start with [Contributing](CONTRIBUTING.md) and the
  [testing guide](docs/contributing/README.md) for local checks and PR requirements.
- **Help bring this workflow to another AI coding tool.** If you use Cursor, Gemini CLI, or
  Codex, [open an issue](https://github.com/urmich/ai-sdlc-framework/issues) to
  discuss what support would require.

## Documentation and support

[Documentation](docs/README.md) · [Support](SUPPORT.md) ·
[Security reporting](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md) ·
[Ownership and review](OWNERSHIP.md) · [Releasing](RELEASING.md)

An independent open-source project under the [MIT license](LICENSE), maintained in free
time.

<!-- for repository -->
Not affiliated with or endorsed by GitHub or Anthropic.
<!-- end -->
