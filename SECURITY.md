# Security policy

## Supported versions

Use the latest version under
[Releases](https://github.com/urmich/ai-sdlc-framework/releases). Fixes come in a new version.
Older versions are not updated, and there is no guaranteed response time.

## Report a vulnerability

Use the
[private report form](https://github.com/urmich/ai-sdlc-framework/security/advisories/new). You need
a GitHub account. GitHub's API reports private vulnerability reporting for this repository as
`enabled: true`.

Do not disclose exploit details or secrets in public Issues. If the form does not work for you, open
an [issue](https://github.com/urmich/ai-sdlc-framework/issues) that only asks for a private way to
reach the maintainer.

Please include:

- the version, and how you installed it,
- what an attacker could do, and what they need for it,
- the steps to reproduce it in an installation of your own,
- what you expected and what happened, without passwords or tokens.

Do not test against other people's systems. Please agree on a publication date with the maintainer.

## What the framework protects, and what it does not

- **The hooks are no access control.** They guide the agent, and in an unattended run they also
  refuse steps that come too early. They cannot stop an agent that goes around them. Use the
  permissions of your agent CLI, your operating system and your Git host to limit it.
- **The records are ordinary files.** A program with your permissions can change them. They also
  contain [the messages that you type](docs/usage/README.md#your-messages) as text, on your computer
  only.
- **A field that says `Passed` or `verified` is not proof.** Evidence is verified against its
  source.
- **The CLI makes no network calls** and has no runtime dependencies. You still depend on Node.js,
  npm, your agent CLI and your other tools.
- **An unattended run** acts with your credentials while nobody watches.
  [Prepare it](docs/usage/unattended.md#before-you-start).

[Architecture](docs/architecture/README.md) explains the boundaries. The project publishes checksums
and signed evidence with its releases. It does not have a software bill of materials, CodeQL analysis
or a certification. [This table](docs/contributing/documentation.md#fr-054-adopted-and-deferred) lists
what was adopted.
