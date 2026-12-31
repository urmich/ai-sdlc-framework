// Sentences that sessions with a live model needed. Without them the session went wrong in the way named here, and no
// other test noticed that one was gone. If you change one, keep its meaning, change it here too, and run the eval.

/** In the installed instructions: file, sentence, what happened without it, and the eval that shows it. */
export const instructionLessons = [
  ['assets/instructions.md', 'A guide of a later job is not ready work.', 'The agent read all guides at once', 'percent'],
  ['assets/instructions/coding/unattended.md', 'Then review all three once with `--scope final-3doc`, none alone.', 'Each document was reviewed again alone after a change', 'history'],
  ['assets/instructions/coding/unattended.md', 'Change the Test Plan only if the condition or the expected result of a test changes', 'Each small change of a test led to three more reviews', 'history'],
  ['assets/instructions/publishing/unattended.md', 'Begin your part of the body with "Please decide": each assumption that you made and that limits what the user asked for, and what the user cannot do because of it.', 'The user did not learn that the chosen solution cannot do something', 'saved-formula'],
  ['assets/instructions/reviewing/unattended.md', 'Commit what is to be reviewed. Below the title, the message says what you decided and why.', 'The reviewer did not know the reason and asked for the opposite', 'history'],
  ['assets/instructions/reviewing/unattended.md', '**Fix all findings together,** large and small.', 'One review for each finding', 'history'],
  ['assets/instructions/starting/manual.md', 'a reply counts only for the decision that you prepared before it', 'One question asked for both approvals. Only the first was recorded, and a later session asked for the second one again', 'ordinary-asks-first'],
  ['assets/instructions/starting/unattended.md', 'run `git config branch.<feature>.gh-merge-base <branch>`. Then the code review compares with that branch.', 'The review compared with the wrong branch, and there was no pull request', 'percent'],
  ['assets/instructions/starting/unattended.md', 'sdlc receipt latest --session ID', 'The command was refused', 'percent'],
  ['assets/instructions/starting/unattended.md', 'Register one that exists already without `planned` before you change it.', 'The registration was refused', 'percent'],
  ['assets/instructions/starting/unattended.md', '**If the chosen solution cannot work, choose another one.**', 'The agent stopped without a result', 'saved-formula'],
  ['assets/instructions/testing/common.md', 'If the Test Plan names a command for each test, run only `sdlc test run`.', 'The agent ran the same tests twice', 'percent'],
  ['assets/instructions/testing/unattended.md', 'Run every test before the code review if it can run here, also a test of the real program.', 'A failed test after the review made the review invalid', 'history'],
  ['assets/lifecycle-intent.md', 'The stage is then short: name the requirement or the tests that cover the change, and ask the user to approve them for it.', 'The agent treated a small fix as approved', 'ordinary-asks-first'],
  ['assets/lifecycle-intent.md', 'change no program or test file before the user has approved Requirements and the Test Plan for this change, or has skipped them.', 'The program changed before the user had approved anything', 'ordinary-asks-first'],
  ['assets/skills/sdlc-requirements/SKILL.md', 'Begin "Understood request" with what the user asked for, word for word in quotation marks, and add each later message that changes it.', "The user's own words were on one computer only", 'history'],
  ['assets/skills/sdlc-requirements/SKILL.md', 'If the request names a ticket or another source, also say what that asks for: not every reader can open it.', 'The reviewer could not open the ticket and answered Blocked', 'review-closed-ticket'],
  ['assets/templates/requirements.md', "Quote the user's request word for word, without secrets and without delivery instructions.", "The user's own words were on one computer only", 'history'],
];

/** In the task that the framework gives the reviewer: sentence, the reviews that get it, what happened without it, eval. */
export const reviewerLessons = [
  ['Do not demand anything beyond it: no new guarantee, protection or platform.', ['requirements', 'candidate'], 'The reviewer demanded separate users of the operating system', 'review-invents-nothing'],
  ['it is enough if a document names it as a known limit, in one sentence.', ['requirements', 'candidate'], 'Each rare case led to a new mechanism, and that to new findings', 'history'],
  ['If the userRequest names a ticket or another source, read it: what it asks for is part of the request.', ['requirements'], 'The reviewer could miss a point of the ticket', 'review-reads-ticket'],
  ['That you cannot open it is no finding and no reason for Blocked.', ['requirements'], 'The reviewer could not open the ticket and answered Blocked', 'review-closed-ticket'],
  ['some wrong program could still pass it, is no finding: such a program can be invented for every test.', ['requirements', 'candidate'], 'Each review invented another wrong program', 'history'],
  ['Do not use a skill or an instruction of AI SDLC', ['requirements', 'candidate'], 'The reviewer loaded the instructions of the agent', 'history'],
  ['AI SDLC itself is not part of the review: do not read its source code, and report nothing about its settings or records.', ['requirements', 'candidate'], 'The reviewer reviewed the framework', 'percent'],
  ['If a test fails only sometimes, one failure is proof enough', ['candidate'], 'The reviewer repeated one test for many minutes', 'history'],
  ['Correctness decides first: a solution that cannot do its work there, or that breaks a rule of the project, is never better', ['requirements'], 'A simple solution that cannot work would win', 'review-simplest-solution'],
  ['If nothing uses it directly, for example after a refactoring, say what must be true afterwards instead.', ['requirements'], 'Not every solution has a user', 'review-without-user'],
  ['Rate this review from 1 to 10', ['requirements', 'candidate'], 'The second review found what the first one had missed', 'history'],
];
