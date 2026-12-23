// Everything that differs between the agent CLIs that the framework supports.
// The rest of the framework works on one form, the hook payload of Copilot. An
// adapter translates each call of its CLI into that form.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { choice, requireThat } from './core.mjs';
import { readJson } from './files.mjs';

const EXECUTING_COPY = fileURLToPath(new URL('..', import.meta.url));
const fields = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

const copilot = {
  id: 'copilot',
  name: 'Copilot',
  homeVariable: 'COPILOT_HOME',
  homeDirectory: '.copilot',
  instructionsFile: 'copilot-instructions.md',
  sessionVariables: [],
  reviewCommand: 'GitHub Copilot CLI /review',
  hookContract: 'GitHub Copilot CLI hooks reference, camelCase, snake_case and documented PascalCase payloads (2026-09-09)',
  questionContract: 'Full textResultForLlm receipt only; arbitrary transcript imports unsupported',
  words: {
    HOST: 'Copilot',
    HOST_CLI: 'Copilot CLI',
    SESSION_VARIABLE: 'COPILOT_AGENT_SESSION_ID',
    REVIEW_TOOL: 'GitHub Copilot CLI `/review`',
    REVIEW_COMMAND: '/review',
    REVIEW_NOTE: '',
    APPROVAL_NOTE: '',
    QUESTION_RULE: `Do not use \`ask_user\`:
its answers do not count in this session, and in autopilot Copilot writes them
itself.`,
    REVIEWER_NOTE: '',
    END_TURN: 'end your turn, in autopilot with\n  `task_complete`',
  },
  readHook: (event, payload) => ({ event, payload, options: {} }),
  writeHook: (event, result) => {
    if (event !== 'gate' || !(result.advisory || result.unmanaged)) return JSON.stringify(result);
    const advisory = advisoryText(result);
    return advisory ? `${JSON.stringify({ type: 'progress', message: advisory })}\n{}` : '{}';
  },
};

const advisoryText = result => result.advisory && result.advisoryReason ?
  `AI SDLC advisory: ${String(result.advisoryReason).replace(/\s+/gu, ' ').slice(0, 500)}` : null;

// Claude Code event, the framework's command for it, and its time limit in seconds.
export const CLAUDE_HOOKS = [
  ['SessionStart', 'sessionStart', 15],
  ['UserPromptSubmit', 'userPromptSubmitted', 15],
  ['PreToolUse', 'gate', 5],
  ['PostToolUse', 'postToolUse', 5],
  ['PostToolUseFailure', 'postToolUseFailure', 5],
  ['PreCompact', 'preCompact', 5],
  ['Stop', 'agentStop', 5],
  ['SessionEnd', 'sessionEnd', 5],
];
// The version in test/claude-cli. A newer one can change a hook without notice.
export const CLAUDE_TESTED_VERSION = '2.1.357';
const CLAUDE_EVENTS = new Map(CLAUDE_HOOKS.map(([claudeEvent, event]) => [event, claudeEvent]));
const CLAUDE_CONTEXT_EVENTS = new Set(['sessionStart', 'userPromptSubmitted', 'postToolUse', 'postToolUseFailure']);
const CLAUDE_MODELS = ['opus', 'sonnet', 'haiku', 'fable'];
const CLAUDE_TOOLS = {
  Agent: 'task', Task: 'task', Bash: 'bash', PowerShell: 'powershell',
  Read: 'view', Glob: 'glob', Grep: 'grep', WebFetch: 'web_fetch', WebSearch: 'web_search',
  Edit: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit', Write: 'create', AskUserQuestion: 'ask_user',
  // These affect the conversation only, like Copilot's list of open tasks.
  ...Object.fromEntries(['TodoWrite', 'TaskCreate', 'TaskGet', 'TaskList', 'TaskUpdate', 'TaskOutput', 'TaskStop',
    'BashOutput', 'KillShell', 'Skill', 'ToolSearch', 'EnterPlanMode', 'ExitPlanMode', 'ListAgents', 'SendMessage',
    'SubagentHandback', 'ReportFindings', 'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup',
    'ListMcpResourcesTool', 'ReadMcpResourceTool'].map(name => [name, 'update_todo'])),
};
const SCHEDULING_TOOL = /cron|schedul|wakeup|trigger|remind|later/iu;
// Claude Code starts a message that no person typed with a tag of its own.
const HOST_MESSAGE = /^\s*(?:<(?:[a-z]+(?:-[a-z]+)+|channel)[\s>]|Another Claude session sent a message\b)/u;
const TASK_NOTIFICATION = /^\s*<task-notification>\s*<task-id>([A-Za-z0-9._:-]{1,128})<\/task-id>/u;
const REVIEW_PROMPT = /^\[SDLC doc-review attempt: /u;
const MODEL_REFUSAL = /\bmodel_not_found\b|issue with the selected model/u;

// Claude Code escapes everything in a notification that it did not write itself.
function notificationField(message, name) {
  const start = message.indexOf(`<${name}>`);
  const end = message.indexOf(`</${name}>`, start);
  return start < 0 || end < 0 ? undefined : message.slice(start + name.length + 2, end)
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

// A refused model has to read like Copilot's refusal, which starts the fallback.
const failureText = value => typeof value === 'string' && MODEL_REFUSAL.test(value) ?
  `The model is not available: ${value}` : value;

// The Agent tool takes a short name and answers with a full one. A full name that
// contains the short name confirms it. A different name stays visible.
function reportedModel(requested, resolved) {
  if (typeof resolved !== 'string') return undefined;
  const words = resolved.toLowerCase().split(/[^a-z]+/u);
  const other = CLAUDE_MODELS.some(name => name !== requested && words.includes(name));
  return requested !== undefined && !other ? requested : resolved;
}

function claudeToolArguments(name, input) {
  if (name === 'task') {
    return { ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
      agent_type: input.subagent_type ?? 'general-purpose',
      ...(input.model === undefined ? {} : { model: input.model }),
      ...(input.effort === undefined ? {} : { reasoning_effort: input.effort }),
      ...(input.run_in_background === false ? {} : { mode: 'background' }) };
  }
  return input.notebook_path === undefined ? input : { ...input, path: input.notebook_path };
}

function claudeAgentResult(input, response) {
  const { status, agentId, agentType, resolvedModel, content } = fields(response);
  const model = reportedModel(input.model, resolvedModel);
  return { status: status === 'async_launched' ? 'running' : status,
    ...(agentId === undefined ? {} : { agent_id: agentId }), ...(agentType === undefined ? {} : { agent_type: agentType }),
    ...(model === undefined ? {} : { model }), ...(content === undefined ? {} : { content }) };
}

function readClaudeHook(event, payload) {
  const { session_id: sessionId, cwd, agent_id: agentId } = payload;
  const base = { sessionId, cwd };
  if (event === 'sessionStart') {
    return { event, payload: { ...base, source: payload.source },
      options: payload.source === 'compact' ? { continues: true } : { awaitsFirstMessage: true } };
  }
  if (event === 'userPromptSubmitted') {
    const prompt = payload.prompt;
    const finished = TASK_NOTIFICATION.exec(prompt)?.[1];
    if (finished) {
      const status = notificationField(prompt, 'status');
      const result = notificationField(prompt, 'result');
      return { event: 'postToolUse', options: { reportOf: finished }, answersAs: event,
        payload: { ...base, toolName: 'read_agent', toolArgs: { agent_id: finished },
          toolResult: { agent_id: finished, status: ['completed', 'failed'].includes(status) ? status : 'cancelled',
            ...(status === 'completed' ? { content: [{ type: 'text', text: result ?? '' }] } :
              { error: failureText(notificationField(prompt, 'summary') ?? 'The sub-agent was stopped') }) } } };
    }
    if (agentId !== undefined || typeof prompt !== 'string' || HOST_MESSAGE.test(prompt)) return null;
    return { event, payload: { ...base, prompt }, options: { rejectScheduled: true } };
  }
  if (['gate', 'postToolUse', 'postToolUseFailure'].includes(event)) {
    const input = fields(payload.tool_input);
    const toolName = CLAUDE_TOOLS[payload.tool_name] ?? payload.tool_name;
    if (event !== 'gate' && toolName === 'ask_user') return null;
    const options = {};
    if (event === 'postToolUse' && payload.tool_name === 'SubagentHandback' && agentId !== undefined &&
        typeof input.message === 'string' && input.message.includes('"verdict"')) {
      options.agentReport = { agentId, report: input.message };
    }
    if (event === 'postToolUse' && SCHEDULING_TOOL.test(payload.tool_name)) {
      options.scheduled = [input.prompt, input.message, input.text];
    }
    const toolResult = toolName === 'task' ? claudeAgentResult(input, payload.tool_response) : undefined;
    if (toolResult?.status === 'completed') options.reportOf = toolResult.agent_id;
    // Only the start of a background run names the model.
    if (toolResult?.status === 'running' && toolResult.model && REVIEW_PROMPT.test(input.prompt)) {
      options.agentReport = { agentId: toolResult.agent_id, model: toolResult.model };
    }
    return { event, options, payload: { ...base, toolName, toolArgs: claudeToolArguments(toolName, input),
      ...(toolResult ? { toolResult } : {}),
      ...(payload.error === undefined ? {} : { error: failureText(payload.error) }) } };
  }
  if (event === 'agentStop') {
    return { event, payload: base, options: { turnEnded: true,
      scheduled: Array.isArray(payload.session_crons) ? payload.session_crons.map(entry => entry?.prompt) : [] } };
  }
  return { event, payload: base, options: {} };
}

const claude = {
  id: 'claude',
  name: 'Claude Code',
  homeVariable: 'CLAUDE_CONFIG_DIR',
  homeDirectory: '.claude',
  instructionsFile: 'CLAUDE.md',
  settingsFile: 'settings.json',
  sessionVariables: ['CLAUDE_CODE_SESSION_ID'],
  reviewCommand: 'Claude Code /code-review',
  hookContract: `Claude Code hooks in settings.json, tested with Claude Code ${CLAUDE_TESTED_VERSION}`,
  questionContract: 'Answers in the question dialog are not captured; ask in an ordinary message',
  // Claude Code gives no sign that a shell command was refused or interrupted.
  reportsEveryToolEnd: false,
  reviewerModels: CLAUDE_MODELS,
  reviewerEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  words: {
    HOST: 'Claude Code',
    HOST_CLI: 'Claude Code',
    SESSION_VARIABLE: 'CLAUDE_CODE_SESSION_ID',
    REVIEW_TOOL: 'Claude Code `/code-review`',
    REVIEW_COMMAND: '/code-review',
    REVIEW_NOTE: `The review covers the commits of the branch and changes to files that Git tracks,
so add new files with \`git add\`. For another base name the range, for example
\`/code-review main...HEAD\`. The evidence reference is \`claude-code:/code-review\`.
`,
    APPROVAL_NOTE: `Only a message that the user types in this conversation is captured. An answer in
the question dialog (\`AskUserQuestion\`), a task notification, a scheduled prompt
or a message of another agent is not. Ask for an approval in an ordinary message
and end your turn.
`,
    QUESTION_RULE: `Do not ask with
\`AskUserQuestion\`: its answers do not count.`,
    REVIEWER_NOTE: `   Start the reviewer with the \`Agent\` tool. Pass the agent type as
   \`subagent_type\`, the model as \`model\` and the effort as \`effort\`, and leave out
   what the plan leaves out. Set \`run_in_background\` to \`false\`. If the reviewer
   runs in the background anyway, wait for its task notification.
`,
    END_TURN: 'end your turn',
  },
  readHook: readClaudeHook,
  writeHook(event, result) {
    const context = event === 'gate' ? null : result.additionalContext;
    const advisory = event === 'gate' ? advisoryText(result) : null;
    return JSON.stringify({ ...(advisory ? { systemMessage: advisory } : {}),
      ...(context && CLAUDE_CONTEXT_EVENTS.has(event) ?
        { hookSpecificOutput: { hookEventName: CLAUDE_EVENTS.get(event), additionalContext: context } } : {}) });
  },
};

export const HOSTS = Object.freeze({ copilot: Object.freeze(copilot), claude: Object.freeze(claude) });

export const hostHome = (host, home) => path.resolve(home ??
  (process.env[host.homeVariable] || path.join(os.homedir(), host.homeDirectory)));

const manifestFile = home => path.join(home, 'sdlc', 'install-manifest.json');
export const manifestHost = manifest => manifest?.host ?? 'copilot';

async function installedHost(home) {
  const manifest = await readJson(manifestFile(home), { optional: true }).catch(() => null);
  return manifest ? manifestHost(manifest) : null;
}

/** Finds the host and the home of a command. Without any hint this is Copilot, as before. */
export async function selectHost({ host, home } = {}, { executingCopy = EXECUTING_COPY } = {}) {
  if (host === undefined && home === undefined) {
    const own = path.dirname(executingCopy.replace(/[\\/]+$/u, ''));
    if (path.basename(path.resolve(executingCopy)) === 'sdlc' && await installedHost(own) === 'claude') {
      return { host: HOSTS.claude, home: own };
    }
  }
  const selected = HOSTS[host === undefined ? 'copilot' : choice(host, Object.keys(HOSTS), '--host')];
  const directory = hostHome(selected, home);
  const owner = await installedHost(directory);
  if (host === undefined && home !== undefined && Object.hasOwn(HOSTS, owner ?? '')) return { host: HOSTS[owner], home: directory };
  requireThat(owner === null || owner === selected.id, 'HOST_MISMATCH',
    `${directory} holds the framework for ${HOSTS[owner]?.name ?? owner}, not for ${selected.name}. Choose another --home, or --host ${owner}`);
  return { host: selected, home: directory };
}
