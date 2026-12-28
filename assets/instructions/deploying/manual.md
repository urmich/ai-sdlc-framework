# Deploying: DEV, STAGING and PROD

Read this in a session in which unattended mode is off, when the user wants to test in an
environment or to deploy.

## 1. DEV

- After the user's completion of the review and DEV authorization for this candidate, perform
  that attempt without per-job prompts: select or build a matching artifact, deploy, then test.
- Before each remote operation check external access, push authority, implicit pipeline stages,
  push-triggered deployments and conditional PR requirements.
- Reuse a matching available artifact or a matching running build. Never describe an
  unqualified "latest" as verified. Pin build, artifact and deployment identity.
- A test from the development host against live DEV is DEV, not local testing.

## 2. STAGING

- Obtain current DEV completion confirmation before recommending STAGING, and separate
  STAGING promotion consent before its build or deployment. One response may grant both.
- Follow the STAGING environment contract for execution owner and authorized location, or an
  exact authorized fallback. Use user handoff only when that effective policy selects the
  user. Automated suites remain automated regardless of owner. Do not assume access from the
  development host.
- Capture results that are bound to deployment, candidate, cycle and specification, without
  inventing a pass.
- After every required test passes, capture separate explicit STAGING completion for the
  current deployment.

## 3. PROD

- Only then recommend PROD, reporting current PR validation and missing review, merge or
  artifact prerequisites. Framework `{{REVIEW_COMMAND}}` does not satisfy provider approvals, and
  provider approval does not replace the current candidate Review.
- Never automatically execute or queue PROD.

A fix from any environment returns to local units and `{{REVIEW_COMMAND}}`, not to a
remote-only retry. Consent for an old cycle is not reusable.

[Monitoring](../monitoring/common.md) describes how to track the pipelines that you start.
`sdlc/cli/dev-and-staging-evidence.md` describes the commands that record the results.
