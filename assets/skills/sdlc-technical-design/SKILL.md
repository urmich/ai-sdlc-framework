---
name: sdlc-technical-design
description: Design the approved solution and its test impact without implementation, then obtain Coding authorization.
---

Read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before interpreting implementation
language. “Implement this,” “start coding,” urgency, and delivery goals do not
skip Technical Design; only unmistakable lifecycle-bypass intent follows the
shared one-warning override path.

Resume, read the approved requirements/Test Plan and acknowledge orientation.
Read `{{KNOWLEDGE_INSTRUCTIONS}}` and `{{BUILDING_INSTRUCTIONS}}` before
selecting components, toolchains, build
boundaries, or operational prerequisites.
Describe the proposed components, boundaries, state contracts, interfaces,
failure behavior, concurrency, compatibility, information protection and
operational prerequisites. Resolve actual APIs/tool capabilities rather than
inventing methods, defaults, pipelines or environments.

Map the solution to requirements and tests. Keep modules cohesive and complexity
proportionate. Expose uncertainty and alternatives that matter to the user.
Automatically maintain in-scope earlier documents and report each logical batch;
do not redefine out-of-scope work or treat maintenance as new approval.
Add new test needs to the living plan.
For the automatic draft milestone, identify how a representative `runtime`
case will exercise and identify the actual candidate artifact and running
instance at the planned checkpoint, and how test-owned state will be cleaned
and verified even after partial setup. Confirm the target and supported access
from authoritative work context without assuming external authority. Keep the
runtime attempt distinct from ready-to-merge sign-off.
When definitions change, use the shipped PR-coverage guide and CLI helpers to
refresh the in-memory coverage section and expose gaps. Preserve current
source/specification identities; do not create a coverage sidecar, claim tests
passed, publish a PR or change consumer CI policy merely by preparing metadata.

By default, produce no implementation, test code or runnable prototype in this
phase. Apply the shared lifecycle-intent guide if the user explicitly bypasses
this boundary; never treat ordinary implementation language as approval or an
override event.
Plan/register each exact Technical Design locator before creating a new file,
using stable `artifactId` values for multiple member/design documents.
Finalize registration after content exists and evaluate structural conformance.
In interactive mode, present completion for user review. Explain once, in
task-specific language, that the next step is to implement and validate the
agreed design. Prepare the Technical Design → Coding decision with retrievable
snapshots of the canonical artifacts and apply only a matching captured
response or the user's explicit scoped override.

When `SDLC_AUTO_DOC_REVIEW` is active for the current session startup generation,
read `{{REVIEWING_INSTRUCTIONS}}`. First select an independent read-only
specification reviewer suited to the design's architecture, interfaces and
failure behavior; use `sdlc doc-review prepare|finalize` for the `per-doc`
Technical Design review. After a full pass, separately select for holistic
traceability, feasibility and consistency across all registered Requirements,
Test Plan and Technical Design artifacts; use the `final-3doc` scope. Verify
unattended invocation, correlation and exact artifact access for each attempt.
Use fresh review context, not a code/diff review. For either scope, fix and
re-register the affected documents. Narrow retries to current findings and
fixes; after a clean focused pass, run a full review on the same inputs.
Once validly entered, a holistic retry after `ChangesRequired` does
not require another `per-doc` review. Apply delegated Coding approval only
with current passing full `final-3doc` evidence. Report blocked reviews without
inventing credit.
