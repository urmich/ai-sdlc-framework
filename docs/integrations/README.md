# Integrations

The framework works with any Git host: the agent uses your own tools, such as `git`,
`gh` or `az`, and the framework records what was permitted and what happened.

An *integration* adds facts that the framework can trust, for example that a pipeline
run really belongs to this commit. It is a small program of yours that calls the
framework's modules. The framework itself makes no network calls.

| | GitHub and GitHub Actions | Azure DevOps and Azure Pipelines |
| --- | --- | --- |
| Included | [Connection, transport, repository and pipeline run identities, and a host that connects them to the records](github-adapters.md) | [Pipeline run identity and link check](azure-devops.md) |
| You supply | Credentials, authorization, and the functions that verify pull requests, checks, results and artifacts | The same, and the calls to Azure DevOps |

For another system, see [Provider adapters](provider-adapters.md).

## What works without an integration

| Without | With an integration |
| --- | --- |
| The whole workflow up to a pull request | Records of the pull request, its checks and its merge state |
| Local tests and automatic reviews | Verified DEV and STAGING deployments and artifacts |
| A generated pull request description | Merge sign-off, and safe updates of an existing description |

## Pipelines

An agent can start a pipeline when you permit it, and watch any run that you name. It
polls every five minutes while its host is running and has a scheduler. The framework
keeps the identity and state of the run, including the attempt on GitHub. A repeated
attempt or a run of another commit therefore cannot pass for the right one.

Installing the framework creates no workflows, credentials or branch rules in your
project.
