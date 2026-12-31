# Usage

Describe the change you want to the agent. The framework leads the work through
Requirements, Test Plan, Technical Design, Coding, local tests and review.

## Choose how much you approve

| | Attended (default) | [Unattended](unattended.md) |
| --- | --- | --- |
| How it starts | You describe the task in a session | The first message of the session starts with `/sdlc-unattended` |
| Who approves each phase | You | An independent review of each document |
| Who reviews the code | The built-in review of your agent CLI, and you confirm the result | An independent reviewer |
| Who tests the running code | The agent, when you permit it | The agent: locally, and remotely only if a local test is not equal |
| Where it stops | Where you decide | At a draft PR, if you allowed one |
| Who merges and deploys to production | You | You |

Work attended when you want to shape the result as it develops. Work unattended when
the task is small, clear and can wait for your review.

## Start a session

Start your agent CLI in your repository. *Attended* means that you approve each step.
*Unattended* means that independent reviews replace your approvals. The agent then asks for the task.

<!-- for copilot -->
**With GitHub Copilot CLI**

| | From the terminal | In an open window |
| --- | --- | --- |
| Attended | `copilot -i "<task>"` | Type the task, or `/sdlc <task>` |
| Unattended | `copilot --autopilot --yolo -i "/sdlc-unattended"` | `/new`, then `/allow-all`, then Shift+Tab until it shows Autopilot, then `/sdlc-unattended` |
<!-- end -->

<!-- for claude -->
**With the Claude Code CLI**

| | From the terminal | In an open window |
| --- | --- | --- |
| Attended | `claude "<task>"` | Type the task, or `/sdlc <task>` |
| Unattended | `claude --dangerously-skip-permissions "/sdlc-unattended"` | `/clear`, then Shift+Tab until it shows auto mode, then `/sdlc-unattended` |
<!-- end -->

Unattended, the agent can run any command that your account can, so read first
[how to prepare](unattended.md#before-you-start). In an open window, also
[take the permissions back](unattended.md#start-in-an-open-window) afterwards.

## A normal task

1. **Requirements.** The agent asks what is unclear and writes what must be true when
   the work is done. You approve.
2. **Test Plan.** It says what is tested for each requirement and which result is correct. You approve.
3. **Technical Design.** It says what will change and why. You approve.
4. **Coding.** The agent writes code and tests, and runs the planned local tests, unit
   tests first.
5. **Review.** You start the built-in review. Findings are fixed, tested and reviewed again.
6. **Delivery.** You permit the push, the pull request or a deployment, one by one or
   together.

<!-- for copilot -->
**In GitHub Copilot CLI** the built-in review is `/review`. You can approve in a message, or by
answering when Copilot asks you a question.
<!-- end -->

<!-- for claude -->
**In the Claude Code CLI** the built-in review is `/code-review`. Approve in a message that you
type. An answer that you click in a question dialog, or a plan that you accept in plan mode, is
not recorded as an approval.
<!-- end -->

The three documents are saved in your repository. To see where a task stands, ask the
agent.

### Say what you want to change

| You want to | Say, for example |
| --- | --- |
| Skip a phase | "Skip the Technical Design for this change." |
| Approve and go on | "The requirements are approved. Write the test plan." |
| Permit one push | "Push this branch to origin and open a draft PR against main." |
| Take a permission back | "Do not deploy to DEV any more." |

The agent warns once when a skipped step matters, and then does what you said. A
skipped step stays visible as skipped.

### Skills

You do not have to type the names of the phases. Describe the task, and the agent uses the right
skill. You can also type one yourself. Each phase still needs your approval of the one before it,
unless you say that you want to skip it.

| Skill | What it does |
| --- | --- |
| `/sdlc` | Leads a task through all phases, finds saved work again, and follows a pipeline run that you name |
| `/sdlc-requirements` | Clarifies the task and writes the Requirements |
| `/sdlc-test-design` | Writes the Test Plan |
| `/sdlc-technical-design` | Writes the Technical Design |
| `/sdlc-coding` | Writes the code and its tests, runs the local tests and prepares the review |
| `/sdlc-unattended` | Starts [unattended mode](unattended.md). Only you can start it, with the first message of a session. |

## Tests

The Test Plan says only what is tested and which result is correct, so you review the
behavior and not the test tools. The agent decides how each test is implemented and run. It
runs local tests with `sdlc test run`, and the framework reads each result by the name of
the test, for example `T-01: the history keeps only the last 20 calculations`. The agent
cannot record a pass for an automated local test that did not run. See
[Run planned local tests](../reference/cli.md#run-planned-local-tests).

Every change to the code, the tests or the plan needs the tests and the review again.

## Your messages

The framework stores the messages that you type in a session as text, in the folder `sdlc/runtime`
of the home folder of your agent CLI. In an [unattended run](unattended.md) the reviewers get them,
so that they check the work against your own words.

- **They stay on this computer.** The framework does not send them anywhere or write them into a
  commit. The Requirements quote your request, without secrets and personal data.
- **Nothing is removed from them,** and the framework does not delete them after some time. Do not
  type passwords or keys into a session.
- **You can delete them** when the work is finished: each file `requests.json` in the folders
  `sdlc/runtime/sessions` and `sdlc/runtime/work-items`.

## Pull requests and deployments

A draft PR and a PR that is ready to merge are different things. A draft may say that a
test failed or could not run. Before you merge, you can ask the agent for a sign-off: it
checks the review, the tests, open cleanup and your provider's checks. A sign-off needs
a [provider adapter](../integrations/README.md).

In an attended session DEV, STAGING and PROD are separate steps with separate permissions. STAGING is tested by
the owner and in the place that your repository configured, and needs your
confirmation. For PROD the framework only gives a recommendation.

If a test left something behind that could not be removed, every draft says so until
somebody confirms the removal.

## Continue later

Start your agent CLI in the same worktree and say "Resume the CSV export". The agent reads the
records, checks what changed since and continues at the next open step. Before it
repeats a remote action, it looks up whether the first one took effect.

If the agent cannot find the work, check that you are on the same branch and use the
same home folder.

## More

- [CLI reference](../reference/cli.md)
- [Test evidence and requirement coverage in your own CI](evidence.md)
