// Only the user can make a session unattended: the session's first message starts
// with this command. No model interprets it. The sessionStart hook compares the
// text before the model gets its first turn, and a mere mention does not count.
export const UNATTENDED_COMMAND = '/sdlc-unattended';

const TYPED = /^\s*\/sdlc-unattended(?:\s+([\s\S]*))?$/iu;
const REVIEWER_OPTION = /^--reviewer-(model|effort)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))(?:\s+|$)/u;

// Reads the mode, and the optional reviewer model and effort, from the first
// message of a session. An unusable model or effort falls back later, in review.
export function sessionMode(firstMessage) {
  const typed = typeof firstMessage === 'string' ? TYPED.exec(firstMessage) : null;
  if (!typed) return { unattended: false };
  const mode = { unattended: true };
  let rest = typed[1] ?? '';
  for (let option; (option = REVIEWER_OPTION.exec(rest)); rest = rest.slice(option[0].length)) {
    mode[option[1] === 'model' ? 'model' : 'reasoningEffort'] = option[2] ?? option[3] ?? option[4];
  }
  return mode;
}
