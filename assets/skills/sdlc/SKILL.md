---
name: sdlc
description: Orchestrate any development request, recover existing work, or monitor a user-reported pipeline without granting deployment authority.
---

Read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before classifying a development
request or possible lifecycle-stage override. Apply that shared contract rather
than inventing a skill-specific shortcut.

1. Classify intent: development, information-only, follow-up, explicit PR request,
   or reported run. Ask when ambiguous. Sources may include people, documents,
   tickets or incidents; none grants action authority.
   Framework stages are advisory: an explicit user direction to skip or reorder
   a lifecycle stage proceeds through normal host permissions after at most one
   warning. Never present the framework as an execution blocker. Other findings
   make the action unmanaged/uncredited; only Copilot and real host/external
   controls may prevent it. Keep state truthful rather than manufacturing approval.
   A desired final PR/plugin/publication and urgency words such as "go", "start",
   "ASAP", or "end-to-end" are not stage overrides. Start Requirements and
   perform its discovery work. Treat only unmistakable skip/bypass/reorder/reject
   language aimed at the lifecycle as an override.
   Make one concise attempt to follow the current stage for every development
   request. The user may override any stage at any time. If the request already
   rejects it, explain its value once and immediately honor the override.
   Speak naturally: “Let’s first gather and confirm the requirements…” and then
   begin source/guideline discovery. Conventional professional lifecycle
   terminology is fine; do not make implementation-specific receipt/state
   labels the opening response.
   Read `{{KNOWLEDGE_INSTRUCTIONS}}` before resolving project
   conventions or authoritative sources.
2. For development, select/create a local repository and feature branch/worktree
   at the user's target. Use one coordinator and explicit logical member IDs.
   `sdlc init` records identity; it does not run Git setup, publish or authorize code.
   A session rooted in a non-Git parent workspace can run supported reads and
   Git bootstrap commands, then bind the child repository with an explicit
   `--cwd`; do not tell the user to restart Copilot solely to change the root.
   A multi-repository work item may register multiple Requirements, Test Plan,
   and Technical Design documents per member. Use stable `artifactId` values;
   never let one member/document replace another's registration.
   With automatic mode enabled, provision a separate linked Git worktree and
   feature branch from the intended base for each writing task before any
   specification or source changes. Bind each repository member separately.
   Never use a branch switch or force to reuse another task's checkout.
   If a reservation refuses the checkout, follow `sdlc worktree list`.
   Read-only reviewers may inspect the exact frozen checkout.
3. Resume existing work with `sdlc resume`; read returned canonical artifacts and
   acknowledge the session-specific orientation token. Reconcile uncertain
   operations read-only. Explain missing records rather than inventing progress.
4. Use the skill corresponding to the current phase. Capture completion and next
   phase authorization through receipt-bound decisions (or, when
   `SDLC_AUTO_DOC_REVIEW` is active for the current session startup generation,
   through `sdlc doc-review prepare|finalize` and
   `sdlc decision prepare|apply --delegated` for document phases only).
   In automatic mode read `{{REVIEWING_INSTRUCTIONS}}`: choose fresh independent
   read-only reviewers by fit for the individual specification role or holistic
   spec set, supported unattended invocation, observable results, and access
   to the exact artifacts. A code reviewer is not the default for specs.
   Never advance on silence.
   Explain the next stage's task-specific value once in conversational language
   (for example, the Test Plan is the quality gate). If the user rejects it,
   acknowledge and proceed without repeating the argument or demanding the word
   “override.”
5. After Coding's required local tests pass, review the frozen candidate. In
   interactive mode, present the built-in Copilot CLI `/review` command as the
   next required action, consume its findings and capture the user's decision.
   In automatic mode, choose an eligible independent reviewer for code and tests
   with all applicable specs in context; follow
   `sdlc candidate-review prepare|finalize|status` and require matching
   host-observed evidence, not a user receipt. A changed candidate invalidates
   prior Review and runtime evidence. Do not create a duplicate review skill.
6. For PR delivery, resolve provider/repository/source/target/default branch
   from actual metadata, draft intent and publication/push authority. In
   automatic mode, attempt the actual candidate in the relevant authorized
   runtime and always run teardown of the test's exact owned state. Verify
   cleanup or report the gap. Use `sdlc pr runtime-report` to report both
   outcomes prominently in the authorized draft. Fix a candidate defect that
   testing finds before the draft, then repeat local tests, Review and that test.
   Blocked or unverified testing, or a runtime failure that cannot be fixed in this run,
   does not hold the draft; report the exact safe reason.
   Search and reuse one appropriate draft;
   do not create duplicates after a timeout. Record the operation and provider
   facts. The distinct early document-only draft remains unreviewed.
   Use `sdlc pr evaluate` with `purpose: "sign-off"` and the current
   `runtimeReport` separately from draft delivery. Do not automatically
   promote, merge, enable auto-merge or deploy.
7. Attach reported pipelines without creating a work item or queueing another run.
   Record origin `user-reported` and its receipt. Obtain real run identity, check
   scheduler/read capability, claim the monitor and poll immediately. Verify the
   provider web link independently; use a host recurring task at the monitor's
   stored interval (300 seconds/five minutes by default for new monitors;
   existing records retain their actual interval). Use lightweight status reads,
   avoid unchanged notifications and stop/report denied reads without automatic retries.
   Record observations and delivered notices; disclose interruption and retain
   terminal notices until delivered. Never infer tests or stage approval from it.
8. Use `sdlc status` for current work and `sdlc check` for deterministic findings.
   Explain the recommended next action and exact advisory or external blocker.
   Do not inject full logs or duplicate Git/document history into state.

The CLI reference is installed at `sdlc/cli.md`. All structured mutations take
JSON input; the local CLI performs no network operations, commits or pushes.
