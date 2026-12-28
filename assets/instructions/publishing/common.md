# Publishing instructions

Use these instructions before a push, a pull request or its description.

## 1. Push

- For every push, resolve the actual remote and push URL identity, the bound source branch and
  revision, and the destination ref. Do not treat ordinary push permission as force-push or
  remote-ref deletion authority.
- A push can start pipelines and deployments. Check that before you push.

## 2. Pull request

- Resolve provider, repository, source, target and default branch from actual metadata, and
  the draft intent and the authority to publish and push.
- Resolve existing PRs before creating one, and reuse one appropriate PR. Reconcile an
  uncertain creation before you retry, so that a timeout creates no duplicate.
- Never merge, enable auto-merge or bypass policy, not even because CI is green.
- The framework's review, provider reviews, PR validation, merge, artifact production and
  deployment authority are independent of each other.

## 3. Coverage in the description

- Use `sdlc/templates/pr-coverage.md` for the coverage of requirements by tests.
  `coverage prepare` and `coverage inspect` derive a versioned section of the PR description in
  memory from the canonical documents and tests, and identify uncovered ACs or planned
  bindings.
- Do not create coverage, index, binding or policy files, invent passing execution, or
  silently publish metadata. Report uncovered ACs and unimplemented selectors without calling
  them passes.
- Refresh the section for the actual source after authorized commits and pushes, and include
  it only when you create or update an authorized PR.
- Installing or using the framework does not modify a repository's CI/CD, branch rules or
  access, and does not impose a coverage check on it.
