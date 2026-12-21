# Technical Design - <work-item>

Status: Draft

## Solution and requirement mapping

Describe components and boundaries, linking requirements and planned tests.

## Contracts

Specify inputs, outputs, state, persistence, concurrency, errors and recovery.
Identify compatibility constraints, information protection and external authority.

## Validation and operations

Identify local validation, candidate/artifact identity, separate DEV authorization,
STAGING promotion and policy-selected testing owner/location. Document conditional PR policy and independent
publication, review, merge, artifact and deployment permissions.
Verify provider/scheduler capabilities; never invent operational identifiers.
For automatic PR sign-off, describe the applicable Test Plan `runtime` target,
representative scenario and proof of the exact runnable artifact and instance.
Record any capability/access or authorization prerequisites separately from
the ready-to-merge criteria.

## Decisions and limitations

Explain significant trade-offs and unverified assumptions. Keep history in Git.
Update the living Test Plan for newly discovered scenarios. No implementation
until the user approves Coding, explicitly overrides that gate, or (when
`SDLC_AUTO_DOC_REVIEW` is enabled at session startup) both the per-doc Technical
Design review and the holistic final 3-doc review pass and delegated Coding
approval is recorded. Select independent reviewers suited to the design role and
to cross-specification critique respectively, with accessible artifacts and
supported unattended invocation and correlation. Candidate code review is a
separate activity after required local checks pass.
