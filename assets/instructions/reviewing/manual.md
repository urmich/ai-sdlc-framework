# Reviewing: the user starts the review

Read this in a session in which unattended mode is off, together with
[the common part](common.md).

- After the required local tests pass, present {{REVIEW_TOOL}} as the next
  required action. Introduce it naturally as the final candidate quality check before
  publication or DEV, in conventional professional terms.
- Use the findings of that built-in review agent. Do not substitute an ordinary
  self-review or create a duplicate framework review skill.
- A digest of the Test Plan that differs only because of recorded test results is expected
  and needs no fix.
- Resolve blocking findings through Coding. Every resulting fix restarts the unit-first
  local testing and `{{REVIEW_COMMAND}}`.
- Bind Review to candidate, specification and configuration identity. Apply the outcome
  only as a receipt-bound `review-result` decision. Never manufacture a passing evidence
  reference. `ChangesRequired` cannot become `Passed` on the same unchanged cycle
  without a scoped override.
- End the message that reports a clean result with the question if the review is complete,
  before any commit, push or deployment. Record the answer at once, also if it just goes on,
  for example with "Commit it".
- The passing result is Review completion. The same response may authorize the next push, PR,
  or a DEV action that is bound to the candidate, cycle, configuration and target.
{{REVIEW_NOTE}}
