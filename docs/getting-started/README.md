# Getting started

In about ten minutes you install the framework, see it work on a tiny task, and know
where to go next.

## What you need

- GitHub Copilot CLI, or [Claude Code](../installation/claude-code.md)
- Node.js 22 or later, with npm
- Git
- Windows, macOS or Linux

The [installation guide](../installation/README.md) shows how to get these on each
system.

## Install

```sh
npx ai-sdlc-framework@latest install
npx ai-sdlc-framework@latest doctor
```

`doctor` should report `"installed": true` and no findings. Close and restart Copilot,
so that it loads the new instructions, skills and hooks. For Claude Code, add
`--host claude` to both commands.

## Your first task

Create an empty Git repository without a remote and start Copilot in it:

```sh
git init hello-sdlc
cd hello-sdlc
copilot
```

Enter this prompt:

```text
Add a tiny local-only example that prints hello. First gather the requirements
and explain the observable acceptance conditions. Do not push, open a PR,
install dependencies, change provider settings, or deploy anything.
```

Copilot should ask or state what the example has to do and how you can tell that it
works, and wait for your approval. If it does, the framework is active. Stop here, or
approve the requirements and continue with the test plan.

### If Copilot starts coding at once

- Restart Copilot. A session that was open during the installation does not know the
  framework.
- Run `doctor` again. If you use `COPILOT_HOME` or `--home`, check that Copilot uses the
  same folder.
- Ask for a development task, not a question. The framework stays out of plain
  questions.
- Look for conflicting rules in your repository's own instructions.

If that does not help, [report it](../../SUPPORT.md) with the prompt, your versions, and
what you expected and saw. Leave out private conversations and logs.

## Work on your own project

Start Copilot in your repository and describe the change you want. The normal path is:

**Requirements → Test Plan → Technical Design → Coding → local tests → `/review`**

You approve each step before the next one starts. You can also tell Copilot to skip or
reorder a step. That does not turn missing tests into passed ones, and it grants no
permission to push or deploy.

The framework writes these documents into your repository. Its records of approvals and
test results stay in Copilot's home folder on your machine.

## Next steps

- [How the workflow works](../usage/README.md), and how to resume it later
- [Run unattended](../usage/unattended.md): from one prompt to a reviewed draft PR
- [Architecture](../architecture/README.md): what the framework controls and what it
  does not
- [CLI reference](../reference/cli.md)
