# Getting started

In about ten minutes you install the framework, see it work on a tiny task, and know
where to go next.

## What you need

- An agent CLI that the framework supports, and that works on your computer
- Node.js 22 or later, with npm
- Git
- Windows, macOS or Linux

<!-- for repository -->
The supported agent CLIs are GitHub Copilot CLI and the Claude Code CLI.
<!-- end -->

The [installation guide](../installation/README.md) shows how to get these on each
system.

## Install

<!-- for copilot -->
For GitHub Copilot CLI:

```sh
npx ai-sdlc-framework@latest install
npx ai-sdlc-framework@latest doctor
```
<!-- end -->

<!-- for claude -->
For the Claude Code CLI:

```sh
npx ai-sdlc-framework@latest install --host claude
npx ai-sdlc-framework@latest doctor --host claude
```
<!-- end -->

`doctor` should report `"installed": true` and no findings. Close and restart your agent
CLI, so that it loads the new instructions, skills and hooks.

## Your first task

Create an empty Git repository without a remote:

```sh
git init hello-sdlc
cd hello-sdlc
```

<!-- for copilot -->
Start GitHub Copilot CLI in it with `copilot`.
<!-- end -->

<!-- for claude -->
Start the Claude Code CLI in it with `claude`.
<!-- end -->

Enter this prompt:

```text
Add a tiny local-only example that prints hello. First gather the requirements
and explain the observable acceptance conditions. Do not push, open a PR,
install dependencies, change provider settings, or deploy anything.
```

The agent should ask or state what the example has to do and how you can tell that it
works, and wait for your approval. If it does, the framework is active. Stop here, or
approve the requirements and continue with the test plan.

### If the agent starts coding at once

- Restart your agent CLI. A session that was open during the installation does not know the
  framework.
- Run `doctor` again. If you chose another home folder, check that your agent CLI uses the
  same one.
- Ask for a development task, not a question. The framework stays out of plain
  questions.
- Look for conflicting rules in your repository's own instructions.

If that does not help, [report it](../../SUPPORT.md) with the prompt, your versions, and
what you expected and saw. Leave out private conversations and logs.

## Work on your own project

Start your agent CLI in your repository and describe the change you want. There are also
[other ways to start a session](../usage/README.md#start-a-session). The normal path is:

**Requirements → Test Plan → Technical Design → Coding → local tests → review**

You approve each step before the next one starts. You can also tell the agent to skip or
reorder a step. That does not turn missing tests into passed ones, and it grants no
permission to push or deploy.

The framework writes these documents into your repository. Its records of approvals and
test results stay in the home folder of your agent CLI, on your machine.

## Next steps

- [How the workflow works](../usage/README.md), and how to resume it later
- [Run unattended](../usage/unattended.md): from one prompt to a reviewed draft PR
- [Architecture](../architecture/README.md): what the framework controls and what it
  does not
- [CLI reference](../reference/cli.md)
