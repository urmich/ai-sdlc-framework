# Azure DevOps

Azure DevOps works in two ways:

- **With your own tools.** The agent uses `git`, the `az` CLI or an MCP server that you
  set up in Copilot. This needs nothing more.
- **With verified facts.** The built-in `azure-devops` adapter turns a build into an
  identity that the framework can compare. A program of yours reads the build and
  passes it on.

## Tell the framework about your pipelines

Describe your environments in `.sdlc/config.json`, so that a stage name leads to the
right environment:

```json
{
  "schemaVersion": 1,
  "defaultBranch": "refs/heads/main",
  "environments": {
    "DEV": {
      "target": "reports-dev",
      "configDigest": "dev-config-revision",
      "allowedStages": ["Deploy_Dev"]
    }
  },
  "environmentMappings": [
    {
      "provider": "azure-devops",
      "pipeline": "reports-delivery",
      "label": "Deploy_Dev",
      "environment": "DEV",
      "target": "reports-dev",
      "configDigest": "dev-config-revision"
    }
  ]
}
```

All keys are described in the [CLI reference](../reference/cli.md#configuration).

## Verify a pipeline run

The adapter takes the build as Azure DevOps returns it and the result of opening its web
page. It derives the project, repository, pipeline and build, and checks that the page
belongs to that build. A page of another organization, project or build stays
unverified. The input and an example are in
[Provider adapters](provider-adapters.md#azure-devops-reference-adapter).

The adapter does not read pull requests, checks, artifacts or deployments. To record
those, supply your own [verifier functions](provider-adapters.md#verifier-functions).

## Try it without changing anything

Use a local clone of an existing repository and this prompt:

```text
Read only. Do not push, open a PR, start a pipeline or change a work item.

1. Show the Azure DevOps organization, project, repository and default branch of this
   clone.
2. List the pipelines of this repository that I can read.
3. For the latest run of one pipeline, show its build ID, commit, state and web link.
4. Name everything that you could not read. Do not guess it.
```

If access is missing, sign in to the tool that Copilot uses. The framework stores no
Azure DevOps credentials.
