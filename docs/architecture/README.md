# Architecture and trust boundaries

The [design overview](design-overview.md) summarizes historical architecture.
The [core Technical Design](../sdlc/core-framework/technical-design.md) and
[public-readiness design](../sdlc/public-readiness/technical-design.md) are
canonical development records, not proof of deployed controls.

## Boundaries

- **User:** owns consequential lifecycle/delivery decisions. Retrieved source,
  incident text and pipeline output never grant consent.
- **Delegated document approval:** the one exception, and only in
  [unattended mode](../usage/unattended.md). Starting Copilot with
  `SDLC_AUTO_DOC_REVIEW` lets an observed, independent, passing review approve
  exactly three moves: Requirements to Test Design, Test Design to Technical
  Design, and Technical Design to Coding. The setting counts only when
  Copilot's own session start recorded it; running that hook by hand does not
  turn the mode on. The record names the review, not the user. The later code
  review is evidence about the candidate and approves nothing else. A commit,
  push, PR, merge, deployment, policy exception or work-item completion still
  needs the user's own words, and in an unattended run the launch prompt is the
  only place for them. The framework records that prompt but cannot tell whether
  a person or another agent wrote it. An agent that launches a run must pass on
  only what its operator has permitted.
- **Copilot and host tools:** own provider acquisition and execution, credentials
  and real permissions. Framework hooks are advisory and fail open for unmanaged
  forms; they do not replace OS, IAM, sandbox or provider enforcement.
- **Offline CLI:** records bounded state, exact identities and immutable evidence.
  It has no runtime dependencies or cloud network client and does not commit,
  push, change settings or publish on its own.
- **Trusted host verifiers:** establish actual source/run/attempt/artifact facts
  in process. Serialized `Passed`/`verified` flags are not trusted verifier code.
- **Installer:** manages only owned instruction/skill/hook/runtime locations.
  Tests use isolated owned homes; ordinary updates preserve unrelated content.
- **Build/release:** deterministic inventories/checksums identify bytes, not
  consent. Untrusted PR execution has no publication authority. Publishing
  requires separately authorized exact source/artifact/destination prerequisites.

Keep credentials in the authorized acquisition boundary, out of public payloads,
reports and documents. Reproducibility compares identical source/toolchain/input
sets, not unlike historical timings or green job summaries.

## What an unattended run relies on

The framework refuses to *credit* a step without evidence, but its hooks do not
stop an agent that has permission to act. An unattended run therefore depends
on limits set outside the framework:

| Risk | What the framework does | What you provide |
| --- | --- | --- |
| The agent merges or pushes elsewhere | Tells it to stop at the draft, gives no credit beyond it | Protected branches and credentials limited to the task |
| The agent runs a harmful command | Nothing beyond Copilot's own controls | Copilot tool rules and an isolated environment |
| A reviewer misses a defect | Requires an independent, observed full pass on exactly the final files | Your review of the draft PR |
| A run costs more than expected | Reports progress, but sets no limit on review rounds | A Copilot credit limit at launch |
| Two runs change the same files | Reserves one worktree and branch for each run on that repository clone | A separate branch for each run on another machine |

## Limitations

Effective branch rules, private security reporting, provenance availability,
monitor scheduling and corporate approval are external capabilities. Local
fixtures and source configuration cannot prove them. Dependency-free runtime
does not mean dependency-free supply chain. See [security scope](../../SECURITY.md)
and [release prerequisites](../releases/README.md).
