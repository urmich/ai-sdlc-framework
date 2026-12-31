# Coding: unattended mode

Read this in an unattended session, together with [the common part](common.md).

- Commit the finished candidate before `sdlc cycle start`, if commits are
  authorized. A later commit of code, tests or a changed specification needs a new
  cycle and a new Review. A commit that adds only the test results recorded in the
  Test Plan and files under `.sdlc` keeps the Review.
- Change the Test Plan only if the condition or the expected result of a test changes, a test
  is removed, or a test for something new is added. When a test runs, and how the test program
  works, never go into a specification.
- If a registered specification must change, make all changes first and register them.
  Then review all three once with `--scope final-3doc`, none alone. Then repeat the local
  tests. Name the change in the draft PR, not in the document. Recording test results in
  the Test Plan is not such a change.
- Keep the candidate frozen from the last local test to the end of the Review.
  The first candidate review covers what was created, changed or deleted and its blast
  radius, not the whole code base: at least callers, callees, configuration, code that
  shares the same data, files or settings, and the user flows that run through them.
  Later ones cover only the fixes and what they touch.
