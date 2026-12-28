---
name: sdlc-coding
description: Implement and validate the approved design, with unit-first local tests and a review of the finished code.
---

Unless unattended mode is on, read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before interpreting a
Coding request that arrives before its prerequisites. Ordinary implementation/fix/urgency
language returns to the applicable current stage and begins useful work there;
only unmistakable lifecycle-bypass intent follows the shared one-warning
override path.

Resume, load relevant requirements/Test Plan/design and acknowledge orientation.
Read a guide when its job begins, with the file of your mode in the same folder:

| Before | Guide |
| --- | --- |
| Reading unfamiliar parts of the project | `{{KNOWLEDGE_INSTRUCTIONS}}` |
| Implementation | `{{CODING_INSTRUCTIONS}}` |
| Building | `{{BUILDING_INSTRUCTIONS}}` |
| Changing or running tests | `{{TESTING_INSTRUCTIONS}}` |
| The review of the code | `{{REVIEWING_INSTRUCTIONS}}` |
| A push or a pull request | `{{PUBLISHING_INSTRUCTIONS}}` |

Apply compatible project-specific rules first. Implement focused increments and planned tests.
Verify APIs, keep documents aligned, and notify changes.

After every implementation/test/configuration fix, create a current candidate
validation cycle and reset current test projections to NotRun. Run the full local
unit suite first, then every other required local check, with `sdlc test run`: it runs your
command and records the result of each planned test by its name. Preserve prior results as
historical. After the local tests pass, the review of the code follows. Every fix restarts the
local tests from the unit tests.

Report accurate NotRun/Passed/Failed outcomes, blocked capabilities and conformance
deviations. Use complete audit trailers in meaningful commits when authorized.
The local framework CLI does not commit, push, access providers or deploy for you.
