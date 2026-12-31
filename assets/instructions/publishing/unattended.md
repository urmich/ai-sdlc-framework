# Publishing: the draft PR of an unattended run

Read this in an unattended session after the code review has passed, together with
[the common part](common.md).

1. Render the testing and cleanup section with `sdlc pr runtime-report`, for the
   exact draft source and its current passing candidate review.
2. Render the body with `sdlc pr description-prepare`: `class: "pr-create"`,
   `draft: true`, the committed `sourceRevision` and the `runtimeReportId`. The
   installed CLI cannot contact a Git host, so `sdlc pr prepare` refuses there.
   That does not block the draft.
   Begin your part of the body with "Please decide": each assumption that you made and that
   limits what the user asked for, and what the user cannot do because of it.
3. If the launch prompt authorizes the push and the draft, push the named branch,
   look for an open PR from it and, if there is none, open the draft with that
   exact body using your own authorized Git and provider tools. Do not change the
   description of an existing PR; give the user the refreshed section instead.
4. Stop. Report the link, the review and runtime outcomes, any specification
   change, any residue, and what a person must do next. Say it first if a required
   review or test is missing, also when the run ends without a draft.

`sdlc/cli/pull-requests.md` describes the input of these commands. A draft is not a merge-readiness claim. `sdlc pr evaluate` with
`purpose: "sign-off"` assesses that separately.
