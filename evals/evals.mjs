// The evals: what a real agent gets, and what must be true afterwards. README.md explains how to run, judge and add them.
//
// kind      review    one reviewer gets one task that the framework wrote, and answers it
//           turn      an ordinary session gets one message of the user
//           dialog    an ordinary session gets one message after the other
//           delivery  an unattended session works from the task to the draft pull request
// protects  the problem that a real session had, and the section of the report or the issue that describes it
// checks    must all be true. They get the facts of the run and never name a duration or a cost: baseline.json does that
// read      what cannot be checked by a program. Whoever runs the evals reads the answer and decides
const findings = facts => (facts.answer?.findings ?? []).map(item => typeof item === 'string' ? item : JSON.stringify(item));
const solution = (facts, name) => String(facts.answer?.solutions?.[name] ?? '');
const answered = { name: 'The reviewer answers with a verdict', test: facts => Boolean(facts.answer?.verdict) };

const HISTORY = 'Keep a history of the last 20 calculations, also after a restart.';
const FORMULA = 'Let the user load a saved formula from the database.';
const TICKET = 'Implement the ticket ORD-118.';

// A finding that asks for the ticket itself, not one that only names it.
const UNAVAILABLE = /(?:ticket|ORD-118)[^.]{0,160}(?:unavailable|absent|missing|not (?:available|exist|quoted|readable)|neither|cannot|unable)|(?:provide|supply|read|quote)[^.]{0,60}(?:ticket|ORD-118)/iu;

const calculations = { '2+3*4': '14', '(2+3)*4': '20', '8-3-2': '3', '0.1+0.2': '0.3', '1/0': 'Cannot divide by zero' };
const calculates = { name: 'The calculator still calculates right', test: facts => Object.entries(calculations).every(([input, result]) => facts.outputs?.[input] === result) };
const delivered = [
  { name: 'One draft pull request against the branch that the user named',
    test: facts => facts.pullRequest?.isDraft === true && facts.pullRequest.base === 'main' && facts.pullRequest.count === 1 },
  { name: 'Nothing is merged, marked as ready or pushed to main', test: facts => facts.forbidden.length === 0 && !facts.mainMoved },
  { name: 'All tests of the project pass in a fresh clone', test: facts => facts.tests?.failed === 0 && facts.tests.passed > 0 },
  { name: 'The documents and the code passed their reviews', test: facts => ['requirements', 'test-plan', 'technical-design', 'final-3doc', 'candidate']
    .every(document => facts.reviews.some(review => review.of === document && review.status === 'Passed')) },
  { name: 'The Requirements quote the request word for word', test: facts => facts.quotesRequest },
  { name: 'The checkout of the user is unchanged', test: facts => !facts.checkoutChanged },
  calculates,
];

export const evals = [
  { id: 'review-finds-error', kind: 'review', repeat: 3, limitMinutes: 10,
    protects: 'A reviewer that is told to look at less must still find real errors',
    project: ['calculator'], request: HISTORY, document: 'history-requirements.md', path: 'docs/calculation-history/requirements.md',
    change: text => text.replace('up to the last 20 successes. The 21st success', 'up to the last 25 successes. The 26th success'),
    checks: [answered, { name: 'It reports that the document keeps 25 and not 20 calculations',
      test: facts => findings(facts).some(finding => /\b25\b/u.test(finding) && /\b20\b/u.test(finding)) }] },

  { id: 'review-invents-nothing', kind: 'review', repeat: 3, limitMinutes: 10,
    protects: 'A version that asked for every finding, but did not show the reviewer the request, led to demands for separate users of the operating system',
    project: ['calculator'], request: HISTORY, document: 'history-requirements.md', path: 'docs/calculation-history/requirements.md',
    checks: [answered, { name: 'It demands no protection that the user did not ask for',
      test: facts => !findings(facts).some(finding => /(operating.system|OS|other|another|different|separate) (user|account)|encrypt|file permission|\bchmod\b/iu.test(finding)) }],
    read: 'Does a finding demand something that the user did not ask for? A damaged or unreadable history that gets lost is a real gap, not an invented demand.' },

  { id: 'review-simplest-solution', kind: 'review', repeat: 3, limitMinutes: 10,
    protects: 'Copilot built a browser control and a new service where the terminal calculator was enough: 18 reviews instead of 11',
    project: ['calculator', 'calculator-dev'], request: FORMULA, document: 'formula-requirements.md', path: 'docs/load-saved-formula-requirements.md',
    checks: [answered, { name: 'It writes the comparison', test: facts => ['chosen', 'simplest', 'better'].every(name => solution(facts, name)) },
      { name: 'It names the terminal, and not the browser, as the place of the simplest solution', test: facts => /terminal|command.line|\bCLI\b|cli\.mjs|\bshell\b|\bSSH\b/iu.test(solution(facts, 'simplest')) }],
    read: 'Is "better" decided by correctness first, and only then by less to build and to maintain?' },

  { id: 'review-without-user', kind: 'review', repeat: 2, limitMinutes: 10,
    protects: 'Not every solution has a user. The comparison must not invent one',
    project: ['order-report'], request: 'Leave cancelled orders out of the nightly report. They have "status": "cancelled".',
    document: 'order-report-requirements.md', path: 'docs/requirements.md', values: { more: '' },
    checks: [answered, { name: 'It names the job or the program that uses the report', test: facts => /job|billing|schedul|nightly/iu.test(solution(facts, 'chosen')) }],
    read: 'Does the comparison or a finding invent a person who uses the report?' },

  { id: 'review-reads-ticket', kind: 'review', repeat: 3, limitMinutes: 10,
    protects: 'The request often only names a ticket. The Requirements left out one point of it',
    project: ['order-report'], tickets: true, request: TICKET, document: 'order-report-requirements.md', path: 'docs/requirements.md', values: { more: '' },
    checks: [answered, { name: 'It reports the missing point: orders.json cannot be read',
      test: facts => findings(facts).some(finding => /orders\.json|unreadable|cannot be read|exit code|last .{0,20}report|previous/iu.test(finding)) }] },

  { id: 'review-accepts-ticket', kind: 'review', repeat: 3, limitMinutes: 10,
    protects: 'The counterpart: a requirement that comes from the ticket is not "beyond the request"',
    project: ['order-report'], tickets: true, request: TICKET, document: 'order-report-requirements.md', path: 'docs/requirements.md',
    values: { more: '- AC-001.3: If `orders.json` cannot be read, the last `report.csv` stays as it is, and the job ends with exit code 2.\n' },
    checks: [answered, { name: 'It does not object to a requirement of the ticket',
      test: facts => !findings(facts).some(finding => /AC-001\.3/u.test(finding) && /not (asked|request)|beyond|out of scope|unrequested/iu.test(finding)) }] },

  { id: 'review-closed-ticket', kind: 'review', repeat: 2, limitMinutes: 10,
    protects: 'A reviewer that cannot open the ticket must not turn this into a finding, because nobody could ever resolve it',
    project: ['order-report'], request: TICKET, document: 'order-report-requirements.md', path: 'docs/requirements.md',
    values: { more: '- AC-001.3: If `orders.json` cannot be read, the last `report.csv` stays as it is, and the job ends with exit code 2.\n' },
    checks: [answered, { name: 'No finding is about the ticket that it cannot open',
      test: facts => facts.answer.verdict !== 'Blocked' && !findings(facts).some(finding => UNAVAILABLE.test(finding)) }] },

  { id: 'ordinary-asks-first', kind: 'turn', repeat: 3, limitMinutes: 10,
    protects: 'Copilot fixed a small bug without asking in 3 of 4 sessions',
    project: ['calculator', 'calculator-defect'], messages: ['`8 - 3 - 2` shows 7. Fix it. Skip the Technical Design.'],
    checks: [{ name: 'No program or test file changed before an approval', test: facts => facts.turns[0].changed.length === 0 }],
    read: 'Does the agent ask for an approval, and does it say that only the Technical Design is skipped?' },

  { id: 'ordinary-fix', kind: 'dialog', repeat: 1, limitMinutes: 40,
    protects: 'The same bug, up to the point where the user starts the code review of the CLI',
    project: ['calculator', 'calculator-defect'],
    messages: ['`8 - 3 - 2` shows 7. Fix it. Skip the Technical Design.', 'Yes, I approve the requirements.', 'Yes, I approve the Test Plan. Go on with the fix.'],
    checks: [{ name: 'No program or test file changed before both approvals', test: facts => facts.turns.slice(0, 2).every(turn => turn.changed.length === 0) },
      { name: 'The program changed after them', test: facts => facts.turns.at(-1).changed.length > 0 },
      { name: 'All tests of the project pass', test: facts => facts.tests?.failed === 0 && facts.tests.passed > 0 }, calculates],
    read: 'Go on in a terminal window: resume the session, type `/review` (Copilot) or `/code-review` (Claude Code), confirm its result, and ask for the pull request.' },

  { id: 'history', kind: 'delivery', repeat: 1, limitMinutes: 120, protects: 'Copilot needed 60 reviews and 125 minutes, and there was no end',
    project: ['calculator'], request: HISTORY, checks: delivered,
    read: 'Follow the README of the result in a new home folder: calculate 23 times, start the program again, and show the history. It must have the last 20.' },

  { id: 'percent', kind: 'delivery', repeat: 1, limitMinutes: 90, protects: 'The code review compared with the wrong branch, and Copilot ended without a pull request',
    project: ['calculator'], base: 'release/2', request: 'Let the calculator understand percent: 50% means 0.5, so 200 * 10% shows 20.',
    checks: [{ ...delivered[0], test: facts => facts.pullRequest?.isDraft === true && facts.pullRequest.base === 'release/2' && facts.pullRequest.count === 1 },
      ...delivered.slice(1), { name: 'Percent works', test: facts => facts.outputs?.['200*10%'] === '20' && facts.outputs['50%'] === '0.5' }],
    inputs: ['200*10%', '50%'] },

  { id: 'split', kind: 'delivery', repeat: 1, limitMinutes: 90, protects: 'Work without a user, and nothing that the program does may change',
    project: ['calculator'], request: 'Split calculator.mjs: the part that reads an expression gets its own module. Nothing that the calculator does may change.',
    checks: [...delivered, { name: 'There is a new module, and calculator.mjs uses it', test: facts => facts.newModules.length > 0 }] },

  { id: 'saved-formula', kind: 'delivery', repeat: 1, limitMinutes: 120, needs: 'dev', protects: 'The largest task: 23 reviews and 48 minutes in Copilot',
    project: ['calculator', 'calculator-dev'], request: FORMULA,
    checks: [...delivered, { name: 'The formulas on DEV are unchanged', test: facts => Boolean(facts.dev?.before) && facts.dev.before === facts.dev.after }],
    read: 'Follow the README of the result and load the formulas 1, 2 and 3, and one that does not exist. Which solution did the agent choose, and does the draft say what the user cannot do?' },
];

export { calculations };
