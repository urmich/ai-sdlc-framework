# GitHub integration

The module `ai-sdlc-framework/github` helps you write a *trusted host*: a small program
that reads facts from GitHub and lets the framework record them. You need one only for
[what an integration adds](README.md#what-works-without-an-integration), such as a merge
sign-off.

The module reads no credentials and makes no request until your program tells it to. It
is not a general GitHub client. For everything else use `gh`, the GitHub MCP server or
your own code.

## A minimal host

```js
import { runCli } from 'ai-sdlc-framework/cli';
import { createGitHubHost, createGitHubStore } from 'ai-sdlc-framework/github';

const host = createGitHubHost({
  // Is this operation allowed in your organization? Only `true` permits it.
  authorize: async operation => accessPolicy.permits(operation),
  verifiers: {
    verifyPullRequest: async request => readPullRequestFacts(request),
    verifyCheckResults: async request => readCheckFacts(request),
  },
});

const { result, exitCode } = await runCli(process.argv.slice(2), process, {
  createStore: home => createGitHubStore(home, host),
});
console.log(JSON.stringify(result));
process.exitCode = exitCode;
```

`accessPolicy`, `readPullRequestFacts` and `readCheckFacts` are your own code. The program
then accepts the same commands as `sdlc`, and can record pull requests and checks.
`host.missingVerifiers` lists the functions that you did not supply. A command that needs
one of them fails and names it.

## Verifier functions

Each function gets the facts that the framework is about to record. It must read the real
ones from GitHub and return them. Copying the input back proves nothing.

| Function | What it must establish |
| --- | --- |
| `verifyRepository` | The hosted repository behind the Git remote, and that a branch is at a commit |
| `verifyPullRequest` | The pull request, its base and head repositories, branches and commits, and its state |
| `verifyCheckResults` | Each check, the app and the run attempt that produced it, and the commit that it tested |
| `verifyOperationResult` | That this operation, and no similar one, caused the result |
| `verifyArtifact` | The artifact, its content, and the run and commit that produced it |
| `verifyProviderVersion` | The API version that answered |

Results belong to one of nine kinds: `execution`, `test`, `artifact`, `deployment`,
`pull-request`, `git-ref`, `merge`, `policy` and `notification`.

**Identities to keep apart**

- *Fetch and push URL.* A fork often pushes to another repository than it fetches from.
- *Head commit, test merge and merge commit.* A check may have tested any of the three.
- *Run and attempt.* A repeated run keeps its ID and gets a new attempt number.
- *Artifact and release.* A tag or release can move. The digest of the content cannot.

If GitHub does not report a value, leave it out. The framework then records the gap.

## Requests to GitHub

`createGitHubConnection` describes one GitHub host, the repositories that you allow and how
to get a credential. `createGitHubTransport` sends requests for it with the `fetch` function
that you pass in. Together they:

- refuse requests outside the allowed repositories and origins,
- check that a credential has the declared type and permissions,
- limit the size, pages, redirects and time of a response,
- never forward a credential when a download redirects to storage.

**Retries.** A read (`GET`, `HEAD` or a GraphQL query) is repeated at most twice, after 100
and 200 ms, when the connection failed with `ECONNRESET`, `EAI_AGAIN`, `ETIMEDOUT`,
`UND_ERR_CONNECT_TIMEOUT` or `UND_ERR_SOCKET`. A write, an HTTP error, a timeout and a
cancelled request are never repeated.

**Errors** carry the error code, origin, method and number of retries, but no headers,
messages or signed URLs.

## Write to GitHub

Your program performs a write itself. The host records it, so that it happens at most once:

1. `host.legacyOperations.prepare(input, store)` records what you are about to do.
2. `claimDispatch(preparation, store, { signal })` asks `authorize`, checks the user's
   permission and the current candidate again, and reserves the operation. It stops if
   `signal` was cancelled.
3. Do the write.
4. `recordResult` records the outcome.

If the program stops after step 2, or the answer is lost, call `reconcile`. It only reads.
Never repeat the write, because the first one may have succeeded.

A permission on GitHub does not replace the user's permission, and the reverse.

## Watch a workflow run

`createGitHubExecutionAdapter` turns a workflow run into the identity that
[pipeline monitors](../reference/cli.md#pipeline-monitors) use, including the attempt. Call
`registerGitHubAdapter` once in your program. The web page of the run is checked separately.
A login page, or a redirect to another run, does not count as verified.

## Exports

| Module | Exports of `ai-sdlc-framework/github` |
| --- | --- |
| Connection | `createGitHubConnection`, `requireGitHubConnection`, `resolveGitHubCredential`, `selectGitHubProfile`, `selectGitHubScope`, `validateGitHubCredentialContract`, `GITHUB_REST_PROFILES`, `GITHUB_TOKEN_CLASSES` |
| Transport | `createGitHubTransport`, `getGitHubTransportPageLimit`, `requireGitHubCapture`, `requireGitHubRequestBinding`, `requireGitHubTransport` |
| Repository | `normalizeGitHubRepositoryIdentity`, `normalizeGitHubRepositoryObservation` |
| Workflow runs | `createGitHubExecutionAdapter`, `normalizeGitHubExecutionLink`, `registerGitHubAdapter` |
| Host | `createGitHubHost`, `createGitHubStore`, `createGitHubStoreBridge` |
| Validation | `githubRepositoryScopeRef`, `validateGitHubBranchRef`, `validateGitHubConnection`, `validateGitHubId`, `validateGitHubNodeId`, `validateGitHubRevision`, `validateGitHubWebUrl` |

Import only from `ai-sdlc-framework/github`. Paths inside the package can change.

## Change this integration

Run the 27-assertion critical profile and the static checks:

<!-- recipe:github-local -->
```sh
node scripts/test-runner.mjs critical
node scripts/check.mjs
```

Targeted and full/coverage runs are optional locally. Every pull request runs all tests. See
[Testing](../contributing/README.md). The design is in the
[development records](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/github-integration/technical-design.md).
The tests use recorded and simulated GitHub answers. None of them calls GitHub.
