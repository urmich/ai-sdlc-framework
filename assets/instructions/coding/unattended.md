# Coding: unattended mode

Read this in an unattended session, together with [the common part](common.md).

- Commit the finished candidate before `sdlc cycle start`, if commits are
  authorized. A later commit of code, tests or a changed specification needs a new
  cycle and a new Review. A commit that adds only the test results recorded in the
  Test Plan and files under `.sdlc` keeps the Review.
- If a registered specification must change, give the reason in that document and
  register it again. Review each changed document on its own, then all three with
  `--scope final-3doc`, because a change of meaning in a specification has no
  reliable blast radius. Then repeat the local tests. Name the change in the
  draft PR. Recording test results in the Test Plan is not such a change.
- Keep the candidate frozen from the last local test to the end of the Review.
  The first candidate review covers what was created, changed or deleted and its blast
  radius, not the whole code base: at least callers, callees, configuration, code that
  shares the same data, files or settings, and the user flows that run through them.
  Later ones cover only the fixes and what they touch.
