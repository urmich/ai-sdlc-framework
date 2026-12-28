// The OpenAI chat protocol, which Copilot CLI accepts from a custom provider.
import { callsOf, startScriptedModel as start, text } from '../cli-sessions/scripted-model.mjs';

// How Copilot asks the model to summarize a conversation that it compacts.
const SUMMARY_REQUEST = 'Please create a detailed summary of the conversation so far.';

const protocol = {
  isTurn: url => url.endsWith('/chat/completions'),
  other: () => ({ object: 'list', data: [{ id: 'scripted' }] }),
  read({ messages, tools }) {
    // The results of calls that were made at once come one after another.
    const last = messages.at(-1).role === 'tool' ? text(messages.slice(messages.findLastIndex(message => message.role !== 'tool') + 1)
      .map(message => ({ text: text(message.content) }))) : text(messages.at(-1).content);
    return { kind: last.startsWith(SUMMARY_REQUEST) ? 'compaction' : 'turn', last, messages,
      prompt: messages.filter(message => message.role === 'user').map(message => text(message.content)).join('\n'),
      afterTool: messages.at(-1).role === 'tool', tools: tools?.map(tool => tool.function.name) ?? [],
      context: messages.map(message => text(message.content)).join('\n') };
  },
  reply(step, body, count) {
    const calls = callsOf(step);
    const message = calls.length ? { role: 'assistant', content: null, tool_calls: calls.map(({ tool, args }, index) => ({
      index, id: `call_${count}_${index}`, type: 'function', function: { name: tool, arguments: JSON.stringify(args) },
    })) } : { role: 'assistant', content: step.text };
    const finish_reason = calls.length ? 'tool_calls' : 'stop';
    const reply = { id: `reply-${count}`, created: 1, model: 'scripted' };
    const tokens = step.fillContext ? 115_000 : 10;
    const usage = { prompt_tokens: tokens, completion_tokens: 5, total_tokens: tokens + 5 };
    return {
      whole: { ...reply, object: 'chat.completion', choices: [{ index: 0, message, finish_reason }], usage },
      events: [...[
        { choices: [{ index: 0, delta: message, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason }], usage },
      ].map(chunk => `data: ${JSON.stringify({ ...reply, object: 'chat.completion.chunk', ...chunk })}\n\n`), 'data: [DONE]\n\n'],
    };
  },
};

export const startScriptedModel = options => start({ ...options, protocol });
