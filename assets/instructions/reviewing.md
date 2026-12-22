# Reviewing instructions

Use these instructions for specification critique, candidate Review, and focused
code review.

## Automatic reviewer selection

1. Identify the exact input set and review objective before selecting a reviewer.
   For `per-doc`, critique the applicable role: Requirements scope and measurable
   acceptance, Test Plan coverage and realistic evidence, or Technical Design
   feasibility and failure handling. Review every registered artifact for that
   role in scope. For `final-3doc`, check traceability and consistency across
   all three roles and bound repositories. For candidate Review, assess the
   implementation diff and tests against all applicable Requirements, Test Plan
   and Technical Design.
2. Inspect the current session's enabled tools, configured subagents and exposed
   capabilities of installed plugins. Choose by verified function and independence
   from authorship, not a fixed command, agent, plugin, or vendor name. Prefer a
   fresh read-only reviewer suited to the artifact. Use an eligible specialist
   when the work warrants one, and require verifiable evidence for each required
   review. A renamed or replaced capability can qualify on the same terms.
3. Verify the reviewer can be invoked unattended through a currently supported
   host interface, can read the exact authorized inputs, and can return
   structured findings and a verdict via an observable, correlatable result.
   A catalog entry alone does not verify invocation, access or evidence support.
   Reviewer capability selection is separate from the host adapter used to
   correlate the invocation and result; a capability without supported
   correlation cannot earn automatic review credit.
   Pass the complete `dispatchPlan.prompt` unchanged; the prepared scope and
   inputs are already included. Confirm that the reviewer can read and verify
   the referenced specification snapshots, not just their source paths. Use
   the prepared model/effort and reported fallback where applicable.
   Do not research alternatives externally, install or enable tools, elevate
   access, upload restricted artifacts, or treat a user-only command as callable.
   Record reviewer identity and why it fits. If no reviewer qualifies, or a
   result is missing, failed, contradicted or stale, report the blocked review;
   do not infer a pass or substitute self-review.

Use `sdlc doc-review prepare` and `sdlc doc-review finalize` for specification
attempts, including the separate holistic pass. For candidate code review, use
`sdlc candidate-review prepare` with the verified invocation identity and
selection rationale before dispatch. Inspect `sdlc candidate-review status`.
The coordinating agent uses `sdlc candidate-review finalize` to record only
the matching host-observed verdict. Never turn reviewer output into a manual
approval. The framework must correlate the review to the exact frozen candidate,
validation cycle, applicable specs, comparison base and review configuration.
For candidate Review, identify changed code and tests from each pinned member
base through the validated candidate, not only the last commit or dirty files.
Review those changes and their blast radius: unchanged callers, dependencies,
contracts and tests whose behavior can be affected. Stop at that boundary;
there is no separate review of unrelated code.

If a specification changed after Coding was approved, it needs its own review and
then a review of all three documents before candidate Review. Impact cannot be
traced reliably through text, tables or diagrams, so both cover the complete
documents. The prepared input lists each change under `specificationChanges` with
the approved and current snapshots, also for candidate Review. Compare each pair.
A removed or weakened requirement, acceptance criterion, test or design decision
without a stated reason is a blocking finding. So is an image that carries such
content but is not one of the listed artifacts.

### Narrow review after findings

- In automatic mode, start with independent review of the complete
  specification scope or the candidate's impacted scope, as applicable.
  If the reviewer finds issues, address them and prepare a focused review of
  the unresolved or newly actionable findings, the fixes, regression tests,
  and directly affected behavior. Carry forward the latest finding set, not
  every finding from earlier attempts. Keep applicable specs as context.
- Return at most 64 findings and 16 KiB of text. Name the file and line, and
  describe a credential by its location, never by its value. If findings exceed
  the limit or look like credentials, only a redacted or partial set is retained
  and the next review covers the complete scope again.
- Follow the prepared attempt's breadth and findings reference when invoking
  the reviewer. A blocked, stale or unobserved result does not complete focus
  or justify a broader review. Unit-first validation still precedes each
  changed code candidate's review.
- Only after a clean focused pass, independently confirm the applicable scope
  on the same frozen inputs: complete documents for specification review,
  impacted scope for code. Do not advance a specification phase or complete
  candidate Review on a focused pass. The confirming dispatch and verdict
  must be observed. If confirmation raises new issues, return to focused passes.

## 1. Review prerequisites

- Review the exact current candidate after required pre-Review local tests pass.
- Read its requirements, Test Plan, Technical Design, repository instructions,
  and relevant diff/history.
- Confirm generated/status-only files are distinguished from behavior changes.
- Do not treat build success, CI, provider approval, or a prior candidate Review
  as review of changed content.

## 2. Review the behavior chain

- Trace changed public entry points through validation, state mutation, external
  effects, and error handling.
- Check direct callers/callees, data/schema compatibility, and persistence or
  retry boundaries.
- Verify authorization, identity, scope, lifetime, and destination binding for
  externally visible operations.
- Check cancellation, timeout, partial failure, concurrency, idempotency,
  cleanup, and recovery.
- Look for success-shaped fallbacks, swallowed errors, stale evidence, and
  alternate completion paths.

## 3. Code quality and security

- Confirm responsibilities are cohesive and abstraction proportionate.
- Verify inputs and trust boundaries, least privilege, secret handling,
  parameterized commands/queries, and safe paths.
- Check resource lifetime, asynchronous completion, shared state, and race
  conditions.
- Preserve supported public APIs and behavior unless the requirement approves a
  break.
- Report performance problems only when the changed path makes them concrete.

## 4. Review tests as production code

- Confirm tests exercise public behavior and would fail for the reported defect.
- Look for weak assertions, disconnected fakes, string-presence checks,
  over-mocking, hidden network/user-state access, and unverified cleanup.
- Mutate or reason about alternate paths when a test could pass without the
  behavior it claims to prove.
- Check that each planned `Command` runs the test it is planned for and exits
  with a failure when that test fails. `sdlc test run` takes its exit code as the
  result.
- Ensure new bugs receive focused regression coverage and every fix restarts the
  required local validation sequence.

## 5. Findings

- Report concrete, reproducible, high-confidence defects with file/line,
  consequence, evidence, and the required behavior.
- Separate correctness/security findings from optional style suggestions.
- Do not omit a known defect to make the review appear clean.
- Do not inflate uncertain or speculative concerns into blockers; state what
  evidence is missing.

## 6. Closure

- A blocking finding returns work to Coding.
- After each fix, rerun unit-first local validation and Review the changed
  candidate again.
- A clean framework Review remains separate from provider reviewer approval,
  PR validation, merge authority, artifact production, and deployment consent.
- Automatic draft delivery additionally reports the runtime attempt and cleanup
  for the current qualifying candidate Review. Disclose outstanding cleanup in
  any work-item member; it blocks sign-off, not the authorized draft.
  Neither a clean review nor draft delivery establishes ready-to-merge sign-off.
- In interactive mode, record Review completion through current candidate-bound
  evidence and explicit user confirmation. In automatic mode, use only the
  current observed, correlated result, with terminal verdict and blocking
  findings; no user invocation or acknowledgment is required.
