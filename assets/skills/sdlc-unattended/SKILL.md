---
name: sdlc-unattended
description: Run this session unattended, from the task to a draft PR. Only the user starts it, with the first message of a session.
disable-model-invocation: true
---

This text does not turn anything on. The framework has already decided the mode of
this session. Look for its answer in the start message of the session or, after
compaction, at `autoDocReview.enabled` in `sdlc resume`. Without such an answer the
mode is off. Never decide it yourself.

- **If the framework says on,** read `{{UNATTENDED_INSTRUCTIONS}}` before any other
  step and follow it. If the user has not named a task yet, do not start work or make
  one up. Ask for the task in one sentence and end your turn, in autopilot with
  `task_complete`.
- **If the mode is off,** the command was not at the beginning of the session's first
  message. Do what the user asks, and ask for each approval as usual. If they want an
  unattended run, tell them to start a new session with `/sdlc-unattended` and the
  task.
