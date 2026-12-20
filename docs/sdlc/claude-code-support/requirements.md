# Requirements - Claude Code support

Status: Acknowledged requirements baseline for the authorized implementation.

Canonical role: requirements

## Context

Add Claude Code CLI support alongside GitHub Copilot CLI from the single
`ai-sdlc-framework` **npm** package (zero runtime dependencies, selectable host
installation) without modifying either vendor's tool or changing existing
Copilot CLI functionality.

- **Distribution scope:** Claude Code support is **npm-only** — no Claude
  plugin/marketplace package and no standalone, Homebrew, or WinGet expansion
  for Claude. Existing Copilot distribution channels (`npm`, standalone,
  Homebrew, WinGet) remain unchanged (`FR-222`).
- **Editorial scope:** Leave CLI behavior, feature comparisons, and vendor
  capability documentation to each vendor. The
  [core framework requirements](../core-framework/requirements.md) and
  [existing installation guide](../../installation/README.md) define the Copilot
  baseline.

## Requirements

### FR-220 - Use the framework in either CLI

The framework must be usable from a normally launched GitHub Copilot CLI or Claude Code CLI session without a wrapper or per-repository framework installation. Deterministic acceptance evidence covers installed extension registration, rendered guidance, hook receipt capture, and lifecycle command behavior across prompt shapes; live vendor LLM classification remains outside offline CI verification.

**Definition of Done**

- AC-220.1: With only Copilot CLI configured, the installed Copilot extension points, rendered instructions/skills, and lifecycle commands direct development requests (including delivery or urgency wording) into Requirements unless the user explicitly rejects that stage under core FR-046.
- AC-220.2: With only Claude Code CLI configured, the installed Claude extension points, rendered instructions/skills, and lifecycle commands direct development requests (including delivery or urgency wording) into Requirements unless the user explicitly rejects that stage under core FR-046.
- AC-220.3: In each CLI, installed guidance and prompt-hook handling keep information-only requests free of automatic work-item creation.

### FR-221 - Install and maintain only the selected integration

Users must be able to install, update, inspect, and uninstall the framework for their chosen CLI via npm without installing the other CLI or changing its configuration or framework data.

**Definition of Done**

- AC-221.1: Install, update, inspect (`doctor`), and uninstall each integration in an isolated profile where only the selected CLI is configured, without installing or requiring the other CLI.
- AC-221.2: With both integrations installed, updating, uninstalling, or explicitly purging either leaves the other usable and its configuration and framework data unchanged.
- AC-221.3: Installation, maintenance, and explicit purge preserve unrelated settings, user hooks, and files in the selected CLI's configuration; ordinary maintenance reports conflicts on modified framework-owned files without partial overwrite or implicit purge; ordinary uninstall retains runtime state; explicit purge (`uninstall --purge`) removes framework-owned files (including modified framework-owned content) and target runtime state under core FR-048; and clean replacement (`install --purge-existing`) performs that purge and leaves a healthy fresh installation.

### FR-222 - Preserve existing Copilot installations and functionality

Adding Claude Code support must preserve existing Copilot CLI installation commands, distribution channels, framework behavior, and retained work-item history without requiring Copilot users to opt in to Claude Code.

**Definition of Done**

- AC-222.1: Existing Copilot functionality, channels (`npm`, standalone, Homebrew, WinGet), hooks, and behavior remain unchanged, and an existing Copilot installation updates through its documented path and resumes one of its own work items with retained decisions and evidence intact.
- AC-222.2: Existing implicit-host Copilot commands (`install`, `update`, `doctor`, `uninstall`) still select Copilot by default without touching Claude, and non-npm Copilot distribution channels (standalone, Homebrew, WinGet) neither enable nor advertise Claude Code installation.

### FR-223 - Use native CLI extension points without wrappers or fake parity

Each integration must use only the CLI's existing extension points without adding CLI features, altering native session behavior, or emulating missing CLI capabilities.

**Definition of Done**

- AC-223.1: Each integration works with the vendor-distributed CLI using only its existing extension points (no wrappers, vendor CLI changes, or emulated replacements), leaves native session start and resume behavior unchanged, and keeps framework session discovery, work-item bindings, and resume strictly host-local (no cross-CLI session sharing or cross-CLI resume when both CLIs use the same repository, while repository documents remain shared normally).
- AC-223.2: On a Claude-only installation, candidate Review does not require GitHub Copilot CLI or substitute an emulated self-review. Because local `/code-review` reports conversational findings rather than an independently authenticated execution receipt (matching Copilot CLI `/review` under core FR-041), accepted Claude Review evidence is user-attested, receipt-bound native `/code-review` (`/review`) evidence declaring its deterministic per-repository comparison base, complete effective candidate change-set coverage (committed, staged, unstaged, deleted, renamed, and untracked candidate files), and Claude severity classification (`Important` always blocking; `Pre-existing` and `Nit` non-blocking unless explicitly marked blocking), bound to the current candidate, specification, configuration, and explicit user receipt while disclosing live native execution as unverified by the offline ledger. Without accepted evidence (including when native `/code-review` is unavailable and recorded as `Blocked`), Review stays truthfully incomplete and honors explicit user override under core FR-006, FR-045, and FR-046 without recording a passing Review or external authority. GitHub Copilot CLI's `/review` path remains unchanged.

### FR-224 - Preserve core user authority and truthful evidence

In either CLI, the framework must preserve existing core advisory stages, override authority, and receipt-bound evidence invariants (FR-003, FR-006, FR-045, FR-046).

**Definition of Done**

- AC-224.1: In either CLI, lifecycle stages remain advisory: framework hooks never emit a host permission decision or block verdict, explicit stage overrides receive at most one advisory per session and rule set, framework hook execution exits fail-open without requiring a successful decision transaction or state write, and Claude hook registration explicitly configures fail-open execution (exec form with `"onFailure": "continue"` on supported Claude Code versions) while honestly distinguishing framework-controlled output from host-controlled startup/timeout enforcement.
- AC-224.2: Managed approvals and override credit require the host's supported
  user-input hook receipt and a valid prepared-decision or scoped-override
  event binding. In either CLI, capturing a prompt alone creates no credit;
  unsupported callback shapes, identified shell-hook spoofing, agent-authored
  text outside the supported input path, and unverified actions or results
  cannot substitute for that evidence.
  - Copilot retains its existing `userPromptSubmitted` and `ask_user` payload
    checks and unmanaged-input guards; no Claude-specific metadata is required.
  - Claude credits only `UserPromptSubmit` with the matching event name and
    rejects observable subagent (`agent_id`), automation metadata, and host
    notification signals even when a decision is pending. It never credits
    `AskUserQuestion`, which permits programmatic `PreToolUse.updatedInput`
    answers without an interactive-origin contract. Where Claude initiates a
    turn without an origin discriminator, disclose that limitation rather
    than claim offline proof of human origin.

### FR-225 - Document framework installation and use per CLI

Framework documentation must explain how to install, verify, maintain, and use the framework in each CLI while linking to official vendor docs for CLI-specific behavior.

**Definition of Done**

- AC-225.1: A user can find installation, verification (`doctor`), update, uninstall, and first-use instructions for the framework in their chosen CLI, with links to vendor documentation where needed.

## Technical design considerations (not requirements)

| Decision to make | Scope to settle in Technical Design |
| --- | --- |
| Installation and CLI UX | Host selection syntax, user configuration paths for npm installation and maintenance, and rejecting Claude selection in non-npm Copilot channel launchers. |
| Source and asset organization | Separating shared core from CLI-specific hooks, instructions, and skills while installing only the selected host's assets into its config home. |
| Native integration | Exact Claude Code extension points for instructions, skills, hooks (exec form `command` + `args` with `"onFailure": "continue"`), Windows `PowerShell`/`Bash` tool normalization, non-blocking stdout responses, `UserPromptSubmit` receipts (excluding `AskUserQuestion`), and structured user-attested `/code-review` (`/review`) evidence binding. |
