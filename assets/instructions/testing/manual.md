# Testing: the user approves each step

Read this in a session in which unattended mode is off, together with
[the common part](common.md).

- Local success does not authorize DEV-specific builds, deployment or tests. There is no
  automatic DEV build, deployment or test after a fix. Several locally validated fixes may
  precede one authorized DEV attempt.
- A test from the development host against live DEV is DEV, not local testing.
- [Deploying](../deploying/manual.md) describes DEV, STAGING and PROD.
