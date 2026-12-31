# Lifecycle intent

Use this guide whenever deciding whether a user is activating development or
overriding a lifecycle stage. It is the single interpretation contract for the
global instructions, orchestrator, and every focused lifecycle skill.

## Normal development activation

The following language does not skip a stage by itself:

- Implement this, fix this now, start coding, test it, publish it, or create a PR.
- Go, proceed, ASAP, right now, end-to-end, or similar urgency.
- A detailed final deliverable or instruction to complete the whole task.
- Ambiguous wording that could mean either continue the lifecycle or skip it.
- Negated override language such as “do not skip Requirements.”
- Non-lifecycle uses such as “skip this generated file” or “bypass the cache.”
- A small fix, or documents that already cover it. The stage is then short: name the
  requirement or the tests that cover the change, and ask the user to approve them for it.
- An override of another stage. Only the stage that the user named is skipped.
- Records or approvals that this home does not have. Start the work item again with
  `sdlc init` and ask for the approvals again.

In a session in which the user approves each step, change no program or test file before the
user has approved Requirements and the Test Plan for this change, or has skipped them.

Follow the current lifecycle stage. If invoked out of sequence, make one concise,
task-specific attempt to return to the applicable stage and immediately begin
useful work for it, such as source discovery, requirement clarification, Test
Plan design, or Technical Design analysis. Do not merely refuse the requested
outcome.

## Unmistakable lifecycle override

Treat an instruction as a stage override only when it clearly directs the agent
to skip, bypass, reject, or reorder an identified lifecycle stage or the
framework flow. Examples include:

- Skip Requirements and implement directly.
- Bypass Test Design for this fix.
- Do not create a Technical Design.
- Go directly to Coding instead of following the framework stages.

Explain the identified stage's value and consequence once, then honor the
instruction through normal {{HOST}} and host permissions. Keep skipped work
truthfully incomplete or unmanaged. Do not repeat the warning or require
framework-specific vocabulary.

## State boundary

Text interpretation never creates approval, completion, managed credit, or an
override event. Managed state changes still require the framework's
receipt-bound decision process. Unattended mode is the user's choice for one session,
not a stage override: every stage and review still takes place, and only the reviews
named in its guide replace the user's approval. If no matching decision exists, requested work
may continue unmanaged without falsifying lifecycle state.
