// Only the user can make a session unattended: the session's first message starts
// with this command. No model interprets it. The sessionStart hook compares the
// text before the model gets its first turn, and a mere mention does not count.
export const UNATTENDED_COMMAND = '/sdlc-unattended';

const TYPED = /^\s*\/sdlc-unattended(?:\s+([\s\S]*))?$/iu;
const REVIEWER_OPTION = /^--reviewer-(model|effort)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))(?:\s+|$)/u;
// `copilot -p` hands a message over as typed. In a window, Copilot puts the text of
// every skill that the message names in front, each in a context of its own. The
// whole message follows, except if it names one skill, at its start: then the rest of
// the message is that skill's ARGUMENTS, inside the context.
const SKILL = /^The user explicitly invoked the "\/[^"\n]+" skill\.[^\n]*\n+<skill-context name="([^"\n]+)">\n/u;
const SKILL_END = '</skill-context>';
const ARGUMENTS = '\nARGUMENTS: ';
// In autopilot, Copilot sends this message itself when the agent stops too early.
const HOST_CONTINUATION = /^\s*You have not yet marked the task as complete using the task_complete tool\b/u;

export const isHostContinuation = message => HOST_CONTINUATION.test(message);

// Restores what the user typed when Copilot added the text of the command's skill.
export function typedMessage(message) {
  let rest = message;
  let found = false;
  for (let skill; (skill = SKILL.exec(rest));) {
    const context = rest.slice(skill[0].length);
    const end = context.indexOf(SKILL_END);
    if (end < 0) return message;
    if (skill[1] === UNATTENDED_COMMAND.slice(1)) {
      found = true;
      const start = context.slice(0, end).indexOf(ARGUMENTS);
      if (start >= 0) {
        // The task itself can contain the closing tag.
        const task = context.slice(start + ARGUMENTS.length, context.lastIndexOf(SKILL_END)).trimEnd();
        return `${UNATTENDED_COMMAND} ${task}`;
      }
    }
    rest = context.slice(end + SKILL_END.length).replace(/^\n+/u, '');
  }
  return found ? rest || UNATTENDED_COMMAND : message;
}

// Reads the mode, and the optional reviewer model and effort, from the first
// message of a session. An unusable model or effort falls back later, in review.
export function sessionMode(firstMessage) {
  const typed = typeof firstMessage === 'string' ? TYPED.exec(typedMessage(firstMessage)) : null;
  if (!typed) return { unattended: false };
  const mode = { unattended: true };
  let rest = typed[1] ?? '';
  for (let option; (option = REVIEWER_OPTION.exec(rest)); rest = rest.slice(option[0].length)) {
    mode[option[1] === 'model' ? 'model' : 'reasoningEffort'] = option[2] ?? option[3] ?? option[4];
  }
  return mode;
}
