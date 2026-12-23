# Provider adapters

An adapter teaches the framework to recognize a pipeline run of one provider. The framework
itself does not parse provider URLs or guess how a provider names projects, workflows, runs
or attempts.

- For GitHub, use the [GitHub integration](github-adapters.md).
- For Azure DevOps, use the [built-in adapter](#azure-devops-reference-adapter).
- For another provider, write one as described here.

## Normalized execution identity

Every adapter returns:

```json
{
  "provider": "stable-adapter-id",
  "connection": "configured-connection",
  "scopeRef": "opaque-provider-scope",
  "definitionRef": "optional-definition",
  "executionRef": "required-execution",
  "attemptRef": "optional-attempt"
}
```

`scopeRef`, `definitionRef`, `executionRef`, and `attemptRef` are opaque to the
framework. Their meaning and construction must be deterministic within the
adapter. Do not use display names when the provider supplies stable IDs.

**Attempts.** Results of hosted runs also need `attemptKind`: `known` with the actual
`attemptRef`, or `not-applicable` if this kind of run has no attempts.

## Adapter interface

Register the adapter in your program before you verify a link:

```js
import { registerProviderAdapter } from
  'ai-sdlc-framework/provider-adapters';
import { attachMonitor, verifyMonitorLink } from
  'ai-sdlc-framework/monitors';
import { Store } from 'ai-sdlc-framework/store';

const store = new Store('/path/to/the/home/folder');
await store.ready();

registerProviderAdapter({
  id: 'example-ci',
  linkKinds: ['summary', 'logs'],
  async normalizeLinkObservation(observation) {
    const url = new URL(observation.run.webUrl);
    const finalUrl = new URL(observation.finalUrl);
    const providerOrigin = new URL(observation.providerOrigin).origin;
    const executionPath = `/projects/${encodeURIComponent(observation.project.id)}/runs/${encodeURIComponent(observation.run.id)}`;
    const sameExecution = url.protocol === 'https:' &&
      !url.username && !url.password &&
      url.origin === providerOrigin &&
      url.pathname === executionPath &&
      !finalUrl.username && !finalUrl.password &&
      finalUrl.origin === providerOrigin &&
      finalUrl.pathname === executionPath &&
      observation.run.projectId === observation.project.id &&
      observation.run.workflowId === observation.workflow.id;
    return {
      identity: {
        provider: 'example-ci',
        connection: observation.connection,
        scopeRef: observation.project.id,
        definitionRef: observation.workflow.id,
        executionRef: observation.run.id,
        attemptRef: observation.run.attempt,
      },
      url: url.href,
      kind: 'summary',
      accessible: observation.accessible && sameExecution,
      ...(observation.accessible && sameExecution ? {} : {
        reason: 'Execution page is unavailable or identifies another execution',
      }),
    };
  },
});
```

The registration contract requires:

- A stable lowercase adapter ID.
- One or more supported link kinds: `summary`, `job`, `logs`, or `deployment`.
- A normalization function that validates provider-native input and returns
  only `identity`, `url`, `kind`, `accessible`, and an optional `reason`.
- Credential-free HTTPS URLs.
- Provider-specific endpoint and page-shape validation inside the adapter;
  generic verification does not reject provider paths based on words such as
  `api`, `login`, or `job`.
- Exact identity derived from an authorized provider response, not copied from
  the expected monitor record.
- Explicit `accessible: false` when the link cannot be checked.

Two adapters with the same ID are refused. A registration holds for the current process. A
repository cannot load an adapter through its configuration, because that would let source
code vouch for itself.

## Verifier functions

An adapter identifies a run. To record pull requests, checks, results and artifacts, your
program also passes *verifier functions* to the framework:

```js
import { runCli } from 'ai-sdlc-framework/cli';
import { Store } from 'ai-sdlc-framework/store';

await runCli(process.argv.slice(2), process, {
  createStore: home => new Store(home, {
    verifyRepository, verifyPullRequest, verifyCheckResults,
    verifyOperationResult, verifyArtifact, verifyProviderVersion,
  }),
});
```

Supply those that you need. Each one reads the real facts from the provider and returns
them. [GitHub integration](github-adapters.md#verifier-functions) describes what each one
must establish. The ordinary `sdlc` command has no verifiers and refuses such facts.

**Results.** `verifyOperationResult` can also return `executionContext`: the provider,
connection, scope, definition and attempt kind that it established itself. The framework
compares it with the identity of the result.

**Different fetch and push URLs.** `repository observe` checks the fetch URL. With
`pushURL: true` it checks the push URL. Each needs its own fact.

**Early drafts.** To push only documents before the code review, `verifyRepository` must
return `verifiedBranch: { branchRef, revision }`: the target branch was at this commit when
you looked. For a pull request from a fork, look at the repository that hosts the pull
request.

## Perform a write exactly once

1. `prepareOperation(store, input, { adapterContract, hostCallId })` from
   `ai-sdlc-framework/operations` records the intended call. `hostCallId` is the unique ID
   of the call in your host.
2. `claimOperationDispatch` checks the permission and the candidate again and reserves the
   call in one step. Do not use `markDispatching` for this, because it leaves a gap in
   which the program can stop.
3. Make the call.
4. Record the result with the same call ID. After a lost answer, query the provider and
   reconcile. Never repeat the call.

## Azure DevOps reference adapter

The built-in `azure-devops` adapter accepts a bounded projection of an Azure
DevOps build read and link-access result:

```json
{
  "connection": "primary-ci",
  "build": {
    "id": 42,
    "project": { "id": "project-guid" },
    "repository": { "id": "repository-guid" },
    "definition": { "id": 17 },
    "_links": {
      "web": {
        "href": "https://dev.azure.com/example/project/_build/results?buildId=42"
      }
    }
  },
  "access": {
    "accessible": true,
    "finalUrl": "https://dev.azure.com/example/project/_build/results?buildId=42&view=results"
  }
}
```

The adapter derives:

- `scopeRef` from project ID and optional repository ID.
- `definitionRef` from the build definition ID.
- `executionRef` from the build ID.
- The canonical summary URL from `_links.web.href`.

Both the metadata URL and final URL must use the same trusted origin and build
results path and identify the same `buildId`. Additional query parameters are
allowed. Redirects to another organization, host, path, or build remain
unverified.

The adapter does not call Azure DevOps. The agent obtains the build response and
link-access result through an authorized provider tool, then passes the bounded
observation to the framework.

## Adding another provider

1. Define the provider's stable scope, definition, execution, and attempt IDs.
2. Identify an authorized API/tool response that contains those IDs and the
   provider-generated web URL.
3. Implement strict input validation and deterministic normalization.
4. Reject login pages, API endpoints, credentials in URLs, and identity-changing
   redirects.
5. Add fixtures for a valid execution, retries/attempts, wrong scope,
   wrong definition, wrong execution, inaccessible links, and malformed input.
6. Verify that monitor keys, notices, archives, and PR-check association work
   without provider-specific changes outside the adapter.
7. Document required provider capabilities and any unsupported execution type.

If the provider does not supply an ID, return `accessible: false` with a reason. Do not take
it from a display name or a URL.
