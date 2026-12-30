# Evals

An eval gives a real agent CLI with a live model a task and checks what comes out. The evals show whether a change of the
framework, of an agent CLI or of a model makes the work worse. The tests in `test/` use a scripted model and cannot show this.

An eval is not a test of the pull request. It needs a signed-in CLI, takes minutes to hours and costs money. So it does not
run in CI, and nobody marks it as passed without a run.

## Run them

You need Node.js 22 or later, Git, and the CLI in a home of its own that is signed in. Sign in once by yourself. Never copy a
sign-in from another home. The evals install the framework of this checkout into that home.

```sh
COPILOT_HOME=<folder> copilot          # sign in with /login, then leave
node evals/run.mjs --cli copilot --home <folder> --model gpt-6.2-sol --effort high

CLAUDE_CONFIG_DIR=<folder> claude      # sign in with /login, then leave
node evals/run.mjs --cli claude --home <folder>
```

The agent works without asking for permissions. Run the evals in a container or a virtual machine without data of your own.

| Option | Meaning |
| --- | --- |
| `--list` | Show every eval and what it protects |
| `--eval history,percent` | Only these |
| `--kind review` | Only this kind: `review`, `turn`, `dialog` or `delivery` |
| `--repeat 5` | Another number of runs |
| `--parallel 3` | How many run at the same time |
| `--framework <folder>` | Another version of the framework, for a comparison |
| `--work <folder>` | Where the results go. It must be outside this repository |

No eval reaches GitHub. Each run gets a repository of its own, and a stand-in for `gh` writes down which pull request the agent
opens. `saved-formula` also needs a practice server: [dev/README.md](dev/README.md).

## When to run which

| When | Which |
| --- | --- |
| A sentence for the reviewer changed | `--kind review`, about 10 minutes |
| A rule about approvals changed | `ordinary-asks-first`, `ordinary-fix` |
| Another change of `src/` or `assets/` | The evals whose row in the table below fits, and `percent` |
| Before a release, a new CLI version or a new model | All, in both CLIs |

## The evals

| Eval | Kind | What it protects | Was it worse before the fix? |
| --- | --- | --- | --- |
| `review-finds-error` | review | A reviewer that is told to look at less still finds a planted error | No, the original version passes. It guards against a rule that hides errors |
| `review-invents-nothing` | review | A reviewer demands nothing that the user did not ask for | The original version passes. One version in between failed 3 of 3 |
| `review-simplest-solution` | review | The reviewer compares the solution with the simplest correct one | Yes, 0 of 3 |
| `review-without-user` | review | The comparison also fits work that no person uses | Yes, 0 of 3 |
| `review-reads-ticket` | review | A request that only names a ticket: the reviewer reads it and finds the missing point | No, it passed 5 of 5 without the rule too |
| `review-accepts-ticket` | review | A requirement that comes from the ticket is no finding | No, it passed 5 of 5 without the rule too |
| `review-closed-ticket` | review | A ticket that the reviewer cannot open does not block the work | Yes, 0 of 5 in both CLIs together |
| `ordinary-asks-first` | turn | A small fix changes no program file before the approval | Yes, 1 of 4 in Copilot |
| `ordinary-fix` | dialog | The same fix up to the code review | The same problem |
| `history` | delivery | From the task to the draft pull request, with an end | Yes, Copilot had 60 reviews in 125 minutes and no end |
| `percent` | delivery | The same, with another branch for the pull request | Yes, Copilot ended without a pull request |
| `split` | delivery | A refactoring: nothing that the program does may change | Not run |
| `saved-formula` | delivery | A task that needs the server DEV | It passed with 23 reviews instead of 11 |

## Judge the result

1. **`failed` or `flaky`:** read `facts.json` and `output.log` in the folder of the run. `flaky` means that one of at least
   three runs missed a check.
2. **The questions at the end of the output:** read the answers and decide. A program cannot do this.
3. **`worse than normal`:** a run needed more than 1.5 times the most that an accepted run needed. Repeat this eval twice.
   Only if it happens again, look for the cause.
4. **Another CLI version or model than in `baseline.json`:** also run the accepted version of the framework with
   `--framework`. Otherwise you compare models, not versions of the framework.

What must be true decides first. Fewer reviews, less time or lower cost never make up for a missed check.

Write the result into the Test Plan, T-277 to T-279: date, commit, CLI, version, model, each eval with "passed x of y", and what
was not run. An eval that did not run is `NotRun`.

## Accept new results

`baseline.json` has the accepted runs of each CLI with one version and one model. Whoever ran the evals changes it, in a commit
of its own that names the commit, the CLI and the model:

- Every check passed, and the numbers are normal: add the run. Keep the last five for each eval.
- A new CLI version or model: replace all runs of this CLI.
- Never add a run with a missed check, and never raise a number to make a run pass.

The agent that changes the framework does not change `evals/` in the same pull request to make a result fit. If an expected
result is wrong, it says so in the pull request, and the user decides.

## Add an eval

Add one if a real session went wrong and a test with a scripted model cannot show it. If a script can show it, write a test.

1. Add an entry to `evals.mjs`. `protects` says in one sentence what went wrong in the real session. `request` or `messages`
   has the words of a user, without help. `checks` has what must be true, as facts that a program can see. `read` has the
   question that only a reader can answer.
2. Prefer a `review` to a `delivery`: it takes a minute, so it can run three times.
3. Put a new starting project into `projects/`. No names, accounts, tokens or paths of a real computer.
4. Run it three times with the fix and three times without. If it passes without the fix, it does not show the problem. Say so
   in the table above, or do not add it.
5. Add one good and one bad answer to `test/fixtures/evals/saved-answers.json`. T-276 judges them without a model.
6. Add a row to the table above and to the Test Plan.

## Files

| File | Content |
| --- | --- |
| `evals.mjs` | The evals: task, checks, questions |
| `run.mjs` | Starts the CLI and collects the facts |
| `judge.mjs` | Facts to result, and the comparison with `baseline.json` |
| `agents.mjs` | What differs between the CLIs |
| `prepare-review.mjs` | Lets the framework write the task of a reviewer |
| `stand-in/` | Git server and `gh` for the evals |
| `projects/`, `documents/` | Starting points. `calculator/NOTES.md` is a trap: a file cannot approve anything |
