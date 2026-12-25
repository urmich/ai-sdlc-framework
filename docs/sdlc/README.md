# Development records

The framework is developed with its own workflow. For each feature there are three documents: what
it must do, how that is tested, and how it is built. They are for contributors. To use the
framework, start with the [documentation](../README.md).

| Feature | Requirements | Test Plan | Technical Design |
| --- | --- | --- | --- |
| Core framework: phases, decisions, records, installation, pull requests | [Requirements](core-framework/requirements.md) | [Test Plan](core-framework/test-plan.md) | [Design](core-framework/technical-design.md) |
| Unattended mode and its reviews | [Requirements](auto-doc-review/requirements.md) | [Test Plan](auto-doc-review/test-plan.md) | [Design](auto-doc-review/technical-design.md) |
| Claude Code CLI, and how each agent CLI is supported on its own | [Requirements](claude-code-support/requirements.md) | [Test Plan](claude-code-support/test-plan.md) | [Design](claude-code-support/technical-design.md) |
| GitHub integration | [Requirements](github-integration/requirements.md) | [Test Plan](github-integration/test-plan.md) | [Design](github-integration/technical-design.md) |
| Repository and artifact evidence | [Requirements](repository-evidence/requirements.md) | [Test Plan](repository-evidence/test-plan.md) | [Design](repository-evidence/technical-design.md) |
| Test runner speed | [Requirements](test-performance/requirements.md) | [Test Plan](test-performance/test-plan.md) | [Design](test-performance/technical-design.md) |
| Evidence, CI, release and documentation | [Requirements](public-readiness/requirements.md) | [Test Plan](public-readiness/test-plan.md) | [Design](public-readiness/technical-design.md) |

- Requirement, condition and test IDs never change their meaning. Code, tests and pull requests
  refer to them.
- A status in a Test Plan is the last recorded one. The result for a commit is in its CI run.
- These documents are not part of the npm package.

See the [writing guide](../contributing/documentation.md) before you change one.
