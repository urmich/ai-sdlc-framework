// Everything that is special about Claude Code, together with claude-settings.mjs.
// No other module knows it. The framework has its own form for a hook call; this
// adapter translates each call of Claude Code into that form.
import { CLAUDE_HOOKS, inspectSettings, readSettings, SETTINGS_FILE, settingsWithHooks,
  settingsWithoutHooks } from './claude-settings.mjs';

const fields = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

// The version in test/claude-cli. A newer one can change a hook without notice.
export const CLAUDE_TESTED_VERSION = '2.1.357';
const CLAUDE_EVENTS = new Map(CLAUDE_HOOKS.map(([claudeEvent, event]) => [event, claudeEvent]));
const CLAUDE_CONTEXT_EVENTS = new Set(['sessionStart', 'userPromptSubmitted', 'postToolUse', 'postToolUseFailure']);
const CLAUDE_MODELS = ['opus', 'sonnet', 'haiku', 'fable'];
const CLAUDE_TOOLS = {
  Agent: 'task', Task: 'task', Bash: 'bash', PowerShell: 'powershell',
  Read: 'view', Glob: 'glob', Grep: 'grep', WebFetch: 'web_fetch', WebSearch: 'web_search',
  Edit: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit', Write: 'create', AskUserQuestion: 'ask_user',
  // These affect the conversation only.
  ...Object.fromEntries(['TodoWrite', 'TaskCreate', 'TaskGet', 'TaskList', 'TaskUpdate', 'TaskOutput', 'TaskStop',
    'BashOutput', 'KillShell', 'Skill', 'ToolSearch', 'EnterPlanMode', 'ExitPlanMode', 'ListAgents', 'SendMessage',
    'SubagentHandback', 'ReportFindings', 'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup',
    'ListMcpResourcesTool', 'ReadMcpResourceTool'].map(name => [name, 'update_todo'])),
};
const SCHEDULING_TOOL = /cron|schedul|wakeup|trigger|remind|later/iu;
// Claude Code starts a message that no person typed with a tag of its own.
const HOST_MESSAGE = /^\s*(?:<(?:[a-z]+(?:-[a-z]+)+|channel)[\s>]|Another Claude session sent a message\b)/u;
const TASK_NOTIFICATION = /^\s*<task-notification>\s*<task-id>([A-Za-z0-9._:-]{1,128})<\/task-id>/u;
const MODEL_REFUSAL = /\bmodel_not_found\b|issue with the selected model/u;

// Claude Code escapes everything in a notification that it did not write itself.
function notificationField(message, name) {
  const start = message.indexOf(`<${name}>`);
  const end = message.indexOf(`</${name}>`, start);
  return start < 0 || end < 0 ? undefined : message.slice(start + name.length + 2, end)
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

// The words that start the fallback to another model.
const failureText = value => typeof value === 'string' && MODEL_REFUSAL.test(value) ?
  `The model is not available: ${value}` : value;

// The Agent tool takes a short name and answers with a full one. A full name that
// contains the short name confirms it. A different name stays visible.
const shortName = model => typeof model !== 'string' ? undefined :
  model.toLowerCase().split(/[^a-z]+/u).find(word => CLAUDE_MODELS.includes(word));
function reportedModel(requested, resolved) {
  if (requested === undefined || typeof resolved !== 'string') return undefined;
  return [undefined, requested].includes(shortName(resolved)) ? requested : resolved;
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

// The input of the Agent tool with the task from the framework, and the model and effort that belong to it.
function claudeAgentInput(input, { prompt, model, reasoning_effort: effort }) {
  const { model: ignoredModel, effort: ignoredEffort, ...rest } = fields(input);
  return { ...rest, prompt, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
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
      return { event: 'postToolUse', options: { reportOf: finished, rejectScheduled: prompt },
        payload: { ...base, toolName: 'read_agent', toolArgs: { agent_id: finished },
          toolResult: { agent_id: finished, status: ['completed', 'failed'].includes(status) ? status : 'cancelled',
            ...(status === 'completed' ? { content: [{ type: 'text', text: result ?? '' }] } :
              { error: failureText(notificationField(prompt, 'summary') ?? 'The sub-agent was stopped') }) } } };
    }
    if (agentId !== undefined || typeof prompt !== 'string' || HOST_MESSAGE.test(prompt)) return null;
    return { event, payload: { ...base, prompt }, options: { rejectScheduled: prompt } };
  }
  if (['gate', 'postToolUse', 'postToolUseFailure'].includes(event)) {
    const input = fields(payload.tool_input);
    const toolName = CLAUDE_TOOLS[payload.tool_name] ?? payload.tool_name;
    if (event !== 'gate' && toolName === 'ask_user') return null;
    const options = {};
    if (event === 'postToolUse' && payload.tool_name === 'SubagentHandback' && agentId !== undefined &&
        typeof input.message === 'string' && input.message.includes('"verdict"')) {
      options.handedBack = { agentId, report: input.message };
    }
    if (event === 'postToolUse' && SCHEDULING_TOOL.test(payload.tool_name)) {
      options.scheduled = [input.prompt, input.message, input.text];
    }
    const toolResult = toolName === 'task' ? claudeAgentResult(input, payload.tool_response) : undefined;
    if (toolResult?.status === 'completed') options.reportOf = toolResult.agent_id;
    if (toolResult) options.ranModel = fields(payload.tool_response).resolvedModel;
    return { event, options,
      // Claude Code names the model with every tool call. That of a sub-agent is its own.
      ...(agentId === undefined && typeof payload.model === 'string' ?
        { sessionModel: { model: payload.model, effort: fields(payload.effort).level } } : {}),
      payload: { ...base, ...(event === 'gate' && agentId !== undefined ? { agentId } : {}),
        toolName, toolArgs: claudeToolArguments(toolName, input),
      ...(toolResult ? { toolResult } : {}),
      ...(payload.error === undefined ? {} : { error: failureText(payload.error) }) } };
  }
  if (event === 'agentStop') {
    return { event, payload: base, options: { turnEnded: true,
      scheduled: Array.isArray(payload.session_crons) ? payload.session_crons.map(entry => entry?.prompt) : [] } };
  }
  return { event, payload: base, options: {} };
}

export const claude = Object.freeze({
  id: 'claude',
  name: 'Claude Code',
  homeVariable: 'CLAUDE_CONFIG_DIR',
  homeDirectory: '.claude',
  instructionsFile: 'CLAUDE.md',
  guide: 'installation/claude-code.md',
  settings: { file: SETTINGS_FILE, inspect: inspectSettings, read: readSettings, withHooks: settingsWithHooks,
    withoutHooks: settingsWithoutHooks },
  sessionVariables: ['CLAUDE_CODE_SESSION_ID'],
  reviewCommand: 'Claude Code /code-review',
  reviewReference: 'claude-code:/code-review',
  hookContract: `Claude Code hooks in settings.json, tested with Claude Code ${CLAUDE_TESTED_VERSION}`,
  questionContract: 'Answers in the question dialog are not captured; ask in an ordinary message',
  // Claude Code gives no sign that a shell command was refused or interrupted.
  reportsEveryToolEnd: false,
  reviewerModels: CLAUDE_MODELS,
  reviewerEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  words: {
    HOST: 'Claude Code',
    HOST_CLI: 'Claude Code',
    PROJECT_INSTRUCTIONS: 'CLAUDE.md',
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
A plan that the user approves in plan mode (\`ExitPlanMode\`) is not captured either,
also if it starts a new conversation. It completes no stage and grants nothing that
these instructions require an approval for. Use it as input for the current stage,
then ask for that stage's approval as usual.
`,
    QUESTION_RULE: `Do not ask with
\`AskUserQuestion\`: its answers do not count.`,
    REVIEWER_NOTE: `   Use the \`Agent\` tool, one call for each reviewer in the same message. Pass the
   agent type as \`subagent_type\` and set \`run_in_background\` to \`false\`. If a reviewer
   runs in the background anyway, wait for its task notification.
`,
    END_TURN: 'end your turn',
  },
  // The agent type decides the version: a short name keeps the one of the session.
  sessionModel: async ({ recorded }) => ({ model: shortName(recorded?.model), effort: recorded?.effort }),
  isModel: (name, model) => shortName(model) === name,
  typedMessage: message => message,
  typedAnswer: answer => answer,
  isOwnMessage: () => false,
  isOwnAnswer: () => false,
  readHook: readClaudeHook,
  writeHook(event, result, advisory, { tool_input: input } = {}) {
    const decision = result.enforced ? { permissionDecision: result.permissionDecision, permissionDecisionReason: result.permissionDecisionReason } :
      result.replacedArgs ? { updatedInput: claudeAgentInput(input, result.replacedArgs) } : null;
    if (decision) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...decision } });
    const context = event === 'gate' ? null : result.additionalContext;
    return JSON.stringify({ ...(event === 'gate' && advisory ? { systemMessage: advisory } : {}),
      ...(context && CLAUDE_CONTEXT_EVENTS.has(event) ?
        { hookSpecificOutput: { hookEventName: CLAUDE_EVENTS.get(event), additionalContext: context } } : {}) });
  },
});
