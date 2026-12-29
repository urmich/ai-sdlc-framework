# Testing: unattended mode

Read this in an unattended session, together with [the common part](common.md).

## 1. Local tests

- Decide now how each planned test is implemented and run. Automate every test. Begin its
  name with its ID, as [the common part](common.md) says.
- Run every test before the code review if it can run here, also a test of the real program.
  Set only a test apart that cannot run before it, for example because it needs a deployment:
  `sdlc test later --kind DEV --test ID`. Never plan the same test a second time.
- When and how a test runs is no reason to change the Test Plan or another document.
- Run the unit tests with `sdlc test run --kind unit --command "COMMAND"`, then the other
  local tests without `--kind`. A failed test is a finding: fix it and repeat the
  unit-first local tests.
- Only if a test cannot be automated, do it yourself and record what you did and what you
  saw with `sdlc test record`: `{testId,status,did,saw}`.

## 2. Runtime test

Besides the unit tests, make your best effort to run the actual candidate. Unit
tests, mocks and CI status do not count for this. Choose the target and scenario from the
repository instructions or the work item.

**Find the environment yourself** when you implement the tests. Nobody has to name
one in the launch prompt, and the Test Plan does not name it either. Look in the prompt, the repository's documents,
`.sdlc/config.json`, deployment scripts, and pipeline and infrastructure files.

**Test on this computer as much as possible.** A local test replaces a remote one only if
both use the same middleware: the same kind and version of runtime, application server,
database, message broker and so on. Find out what the remote environment uses, and take
the first way that gives an equal test:

1. **Local.** Everything runs here: an environment that the repository describes, for
   example with Docker Compose, the same middleware in containers that you start, or just
   the program if it needs no middleware. If this test is equal, or the repository names no
   remote environment, it is enough. Then do not test remotely.
2. **Hybrid.** The candidate runs here and uses only the missing part, for example the
   database or a web server, from a development, test or staging environment. Nothing is deployed
   there. Reading its data over the network for the test is allowed even if the data must not be
   copied: do not save it on this computer.
3. **Remote.** Deploy the candidate to such an environment, because neither of the two is
   possible. Putting it into a temporary folder there is a deployment too.

If none of them is possible, use the closest local test and say what differs. Many projects
have nothing that can run. Then set no test apart, say so in the draft and go on.

The first two ways run before the code review, like every other local test. If all planned
tests have passed before it, nothing runs after it: report the attempt as `Completed`, with
the way and its reason. Only the third way runs after the code review: set its test apart
with `sdlc test later --kind DEV`, whatever the repository calls the environment.

This test never stops the run. Do not wait or ask for an environment, and do not repair
one. If it does not start or answer, or a deployment fails for a reason outside the
candidate, try once more. Then take the next way that is possible, and give the result in the
reason of the attempt. If nothing works, report the
attempt as `Blocked` with its reason and continue with the draft.

Rules for an environment outside this computer, also if you use only a part of it:

- Deploy to it directly, with commands that run here and put the candidate there. Never
  deploy through a pipeline, a workflow, or a push or script that starts one, because it
  can reach environments that you cannot. Pipeline files only tell you which
  environments exist. The only exception is a pipeline that the launch prompt itself
  orders.
- Staging qualifies too if you can reach it, except that `environments.STAGING` in
  `.sdlc/config.json` keeps its own rules. If several qualify, prefer the one that the
  repository recommends, then development before staging.
- Never use production, or an environment whose purpose is not clear.
- Check the direct access with a read-only command and the sign-ins on this computer. Do
  not sign in, ask for credentials, or create accounts, paid resources or environments.
- Other people may use it. Change nothing that the test does not need, such as their data
  or the structure of a shared database.

Then test the reviewed candidate. All cases are one attempt with one report at its end:

1. Verify access and authority. If either is missing, do not start that case.
2. Before setup can create anything, run `sdlc pr runtime-report` with
   `attempt.status: "Preparing"` and `cleanup.status: "Unverified"`.
3. Run the local case first, with
   `sdlc test run --kind runtime --artifact PATH --command "COMMAND"`, where PATH
   is the file under test. If commits are authorized, commit the results that the
   framework recorded in the Test Plan now, before a DEV deployment, so that nothing
   stays uncommitted: DEV evidence belongs to the deployed commit.
4. For the DEV case record `dev-authorization` with the launch prompt. Deploy the
   candidate directly, check that this version is running, and test it. Recording a
   pass in DEV needs a supported evidence adapter. Without one, give the result in the
   reason of the attempt, and say there that the framework could not confirm it.
5. Always clean up what the test created, such as test data, temporary folders and backups,
   also after a blocked or partial setup, and nothing else. Do not restore an earlier version in a shared
   environment, because it could replace the work of others. Say in the draft that the
   candidate is still deployed there. Verify the cleanup.
6. Report the attempt with `cleanup.settles` set to the preparation's ID. The reason always
   names the way: local, hybrid or remote. For a hybrid or remote test it also says why the
   ways before it were not possible. If a report
   returns `unresolvedCleanupReportId`, carry it along; clear it only with
   `cleanup.resolves`, `status: "Passed"` and no `attempt`, in the member that owns it,
   after verifying the removal.

After an interruption, query `sdlc pr runtime-report` with only `repositoryId`
and settle the open cleanup first.

If the test finds a defect in the candidate, fix it before the draft: update the
affected code, design and Test Plan, then repeat the local tests, the candidate
review and the runtime test. A failed local test never reaches a draft; if it
cannot be fixed, stop and report it. A blocked runtime test, or a runtime failure
that this run cannot fix, does not hold the draft: report it there.
