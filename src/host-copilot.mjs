// Everything that is special about GitHub Copilot CLI. No other module knows it.
import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { UNATTENDED_COMMAND } from './unattended.mjs';

// `copilot -p` hands a message over as typed. In a window, Copilot puts the text of
// every skill that the message names in front, each in a context of its own. The
// whole message follows, except if it names one skill, at its start: then the rest of
// the message is that skill's ARGUMENTS, inside the context.
const SKILL = /^The user explicitly invoked the "\/[^"\n]+" skill\.[^\n]*\n+<skill-context name="([^"\n]+)">\n/u;
const SKILL_END = '</skill-context>';
const ARGUMENTS = '\nARGUMENTS: ';
// In autopilot, Copilot sends this message itself when the agent stops too early.
const CONTINUATION = /^\s*You have not yet marked the task as complete using the task_complete tool\b/u;

// Copilot puts these words in front of every answer to `ask_user`.
const ANSWER = /^\s*User responded: /u;
// Without a person, Copilot answers its own question. A question that the user
// dismissed has no answer either. Neither is user input.
const OWN_ANSWER = /^\s*(?:(?:User responded: )?The user is not available to respond\b|User cancelled the request\.?\s*$)/u;

// Restores what the user typed when Copilot added the text of the command's skill.
function typedMessage(message) {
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

// Copilot tells its hooks no model. It writes it to a log of the session, one JSON
// object per line, where the events of a sub-agent carry an `agentId`.
const sessionLog = (home, sessionId) => path.join(home, 'session-state', sessionId, 'events.jsonl');
// It writes the log in batches, up to half a second late on a busy computer.
const LOG_DELAY_MS = 2_000;

async function* sessionEvents(home, sessionId, types) {
  const file = sessionLog(home, sessionId);
  const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!types.some(type => line.includes(type))) continue;
      let event = null;
      try { event = JSON.parse(line); } catch { /* A line that is still being written. */ }
      if (types.includes(event?.type) && event.data) yield event;
    }
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EBUSY'].includes(error.code)) throw error;
  }
}

async function sessionModel({ home, sessionId }) {
  let selected = {};
  let answered;
  for await (const { type, agentId, data } of sessionEvents(home, sessionId,
    ['session.start', 'session.resume', 'session.model_change', 'assistant.message'])) {
    if (agentId) continue;
    if (type === 'assistant.message') answered = data.model ?? answered;
    else selected = { model: data.newModel ?? data.selectedModel, effort: data.reasoningEffort };
  }
  // With `auto`, Copilot chooses the model for each message.
  const { model, effort } = selected;
  return { model: !model || model === 'auto' ? answered : model, effort };
}

async function ranModel({ home, sessionId, toolCallId, agentId }) {
  const deadline = performance.now() + LOG_DELAY_MS;
  for (;;) {
    let found = false;
    let model;
    for await (const event of sessionEvents(home, sessionId, ['subagent.started', 'subagent.completed'])) {
      if ((toolCallId && event.data.toolCallId === toolCallId) || (agentId && event.agentId === agentId)) {
        found = true;
        model = event.data.model ?? model;
      }
    }
    if (found || performance.now() > deadline || !existsSync(sessionLog(home, sessionId))) return model;
    await pause(100);
  }
}

async function endedCalls({ home, sessionId, calls }) {
  const ended = new Set();
  for await (const { data } of sessionEvents(home, sessionId, ['tool.execution_complete'])) {
    if (calls.includes(data.toolCallId)) ended.add(data.toolCallId);
  }
  return ended;
}

// A sub-agent of Copilot has a session of its own, so a stop without an agent ends the turn.
const readHook = (event, payload) => ({ event, payload,
  options: event === 'agentStop' && payload?.agentId === undefined ? { turnEnded: true } : {} });

export const copilot = Object.freeze({
  id: 'copilot',
  name: 'Copilot',
  homeVariable: 'COPILOT_HOME',
  homeDirectory: '.copilot',
  instructionsFile: 'copilot-instructions.md',
  guide: 'installation/copilot-cli.md',
  sessionVariables: [],
  reviewCommand: 'GitHub Copilot CLI /review',
  reviewReference: 'copilot-cli:/review',
  hookContract: 'GitHub Copilot CLI hooks reference, camelCase, snake_case and documented PascalCase payloads (2026-09-09)',
  questionContract: 'Answers to ask_user count without the words that Copilot puts in front; transcript imports are unsupported',
  words: {
    HOST: 'Copilot',
    HOST_CLI: 'Copilot CLI',
    PROJECT_INSTRUCTIONS: '.github/copilot-instructions.md',
    SESSION_VARIABLE: 'COPILOT_AGENT_SESSION_ID',
    REVIEW_TOOL: 'GitHub Copilot CLI `/review`',
    REVIEW_COMMAND: '/review',
    REVIEW_NOTE: '',
    APPROVAL_NOTE: `An answer to \`ask_user\` counts as a message of the user. Ask for an approval with
one question that has one field. As the input, pass on the complete answer without
the words \`User responded: \`, which Copilot puts in front.
`,
    QUESTION_RULE: `Do not use \`ask_user\`:
its answers do not count in this session, and in autopilot Copilot writes them
itself.`,
    REVIEWER_NOTE: `   Use the \`task\` tool, one call for each reviewer in the same message. Pass the
   agent type as \`agent_type\`.
`,
    END_TURN: 'end your turn, in autopilot with\n  `task_complete`',
  },
  typedMessage,
  typedAnswer: answer => answer.replace(ANSWER, '').trim(),
  isOwnMessage: message => CONTINUATION.test(message),
  isOwnAnswer: answer => OWN_ANSWER.test(answer),
  sessionModel,
  ranModel,
  endedCalls,
  readHook,
  writeHook: (event, result, advisory, payload = {}) => {
    if (event === 'gate' && result.enforced) {
      return JSON.stringify({ permissionDecision: result.permissionDecision, permissionDecisionReason: result.permissionDecisionReason });
    }
    if (event === 'gate' && result.replacedArgs) {
      const given = payload.toolArgs ?? payload.tool_input;
      const { model: ignoredModel, reasoning_effort: ignoredEffort, ...rest } = typeof given === 'string' ? JSON.parse(given) : given;
      return JSON.stringify({ modifiedArgs: { ...rest, ...result.replacedArgs } });
    }
    if (event !== 'gate' || !(result.advisory || result.unmanaged)) return JSON.stringify(result);
    return advisory ? `${JSON.stringify({ type: 'progress', message: advisory })}\n{}` : '{}';
  },
});
