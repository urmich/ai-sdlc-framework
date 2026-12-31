// The Anthropic Messages protocol, which Claude Code speaks with ANTHROPIC_BASE_URL.
import { callsOf, startScriptedModel as start, text } from '../cli-sessions/scripted-model.mjs';

// How Claude Code asks the model to summarize a conversation that it compacts.
const SUMMARY_REQUEST = 'Your task is to create a detailed summary of the conversation';

const parts = ({ content }) => typeof content === 'string' ? [{ type: 'text', text: content }] : content;
const isResult = part => part.type === 'tool_result';
// Work that ended in the background is reported here, sometimes next to a tool's result.
const isNotification = part => part.text?.includes('<task-notification>');

const protocol = {
  isTurn: url => /^\/v1\/messages(?:\?|$)/u.test(url),
  other: url => url.includes('count_tokens') ? { input_tokens: 10 } : {},
  read({ messages, system = [], tools = [] }) {
    // Claude Code adds its reminders next to a tool's result, also as messages of their own.
    const last = messages.slice(messages.findLastIndex(message => message.role === 'assistant') + 1).flatMap(parts);
    const results = last.filter(isResult);
    const written = text(last);
    return { kind: written.includes(SUMMARY_REQUEST) ? 'compaction' : tools.length ? 'turn' : 'other',
      last: results.length ? text([...results, ...last.filter(isNotification)]) : written, messages, afterTool: results.length > 0,
      prompt: messages.filter(message => message.role === 'user')
        .map(message => text(parts(message).filter(part => !isResult(part)))).join('\n'),
      tools: tools.map(tool => tool.name),
      context: [text(system), ...messages.map(message => text(message.content))].join('\n') };
  },
  reply(step, { model }, count) {
    const calls = callsOf(step);
    const content = calls.length ? calls.map(({ tool, args }, index) =>
      ({ type: 'tool_use', id: `toolu_${count}_${index}_${Date.now()}`, name: tool, input: args })) : [{ type: 'text', text: step.text }];
    const usage = { input_tokens: step.fillContext ? 990_000 : 10, output_tokens: 5 };
    const stop_reason = calls.length ? 'tool_use' : 'end_turn';
    const message = { id: `msg_${count}_${Date.now()}`, type: 'message', role: 'assistant', model, stop_sequence: null };
    const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    return {
      whole: { ...message, content, stop_reason, usage },
      events: [
        event('message_start', { message: { ...message, content: [], stop_reason: null, usage } }),
        ...content.flatMap((block, index) => [
          event('content_block_start', { index, content_block: calls.length ? { ...block, input: {} } : { ...block, text: '' } }),
          event('content_block_delta', { index, delta: calls.length ?
            { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } }),
          event('content_block_stop', { index }),
        ]),
        event('message_delta', { delta: { stop_reason, stop_sequence: null }, usage }),
        event('message_stop', {}),
      ],
    };
  },
};

export const startScriptedModel = options => start({ ...options, protocol });
