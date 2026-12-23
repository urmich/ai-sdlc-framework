// A local stand-in for a language model, speaking the OpenAI chat protocol that
// Copilot CLI accepts from a custom provider. It contains no model: every reply
// comes from the test's script. Copilot itself runs each requested tool, hook
// and sub-agent.
import http from 'node:http';

const text = content => typeof content === 'string' ? content :
  Array.isArray(content) ? content.map(part => part.text ?? '').join('\n') : '';

// How Copilot asks the model to summarize a conversation that it compacts.
const SUMMARY_REQUEST = 'Please create a detailed summary of the conversation so far.';

/**
 * A step names a tool with its arguments, or a text. `fillContext: true` reports a
 * nearly full context window, so that Copilot compacts the conversation.
 *
 * @param {object} options
 * @param {string} options.launchPrompt identifies the main agent's conversation
 * @param {(session) => AsyncGenerator} options.main yields the main agent's steps
 * @param {(conversation) => object} options.reviewer returns a sub-agent's next step
 */
export async function startScriptedModel({ launchPrompt, main, reviewer }) {
  const transcript = [];
  let failure = null;
  let script = null;
  let finished = false;
  let compactions = 0;

  async function nextStep(body) {
    const last = text(body.messages.at(-1).content);
    if (last.startsWith(SUMMARY_REQUEST)) {
      compactions++;
      return { text: '<overview>The agent works on the task of the user.</overview>' };
    }
    const prompt = body.messages.filter(message => message.role === 'user')
      .map(message => text(message.content)).join('\n');
    const conversation = { prompt, last, messages: body.messages,
      lastRole: body.messages.at(-1).role, tools: body.tools?.map(tool => tool.function.name) ?? [],
      context: body.messages.map(message => text(message.content)).join('\n') };
    const entry = { agent: prompt.includes(launchPrompt) ? 'main' : 'reviewer', last,
      messages: body.messages.length, step: null };
    transcript.push(entry);
    if (entry.agent === 'reviewer') entry.step = await reviewer(conversation);
    else {
      const started = script !== null;
      script ??= main(conversation);
      const { value } = await script.next(started ? last : undefined);
      finished ||= value?.tool === 'task_complete';
      entry.step = value ?? { text: 'The scripted session has ended.' };
    }
    return entry.step;
  }

  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', async () => {
      if (!request.url.endsWith('/chat/completions')) {
        response.setHeader('content-type', 'application/json');
        response.end('{"object":"list","data":[{"id":"scripted"}]}');
        return;
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      let step = { text: 'The scripted session has failed.' };
      if (!failure) {
        try {
          step = await nextStep(body);
        } catch (error) {
          // End the session; the test reports the original failure.
          failure = error;
        }
      }
      const message = step.tool ? { role: 'assistant', content: null, tool_calls: [{
        index: 0, id: `call_${transcript.length}`, type: 'function',
        function: { name: step.tool, arguments: JSON.stringify(step.args) },
      }] } : { role: 'assistant', content: step.text };
      const finish_reason = step.tool ? 'tool_calls' : 'stop';
      const reply = { id: `reply-${transcript.length}`, created: 1, model: 'scripted' };
      const tokens = step.fillContext ? 115_000 : 10;
      const usage = { prompt_tokens: tokens, completion_tokens: 5, total_tokens: tokens + 5 };
      if (!body.stream) {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ ...reply, object: 'chat.completion',
          choices: [{ index: 0, message, finish_reason }], usage }));
        return;
      }
      response.setHeader('content-type', 'text/event-stream');
      for (const chunk of [
        { choices: [{ index: 0, delta: message, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason }], usage },
      ]) response.write(`data: ${JSON.stringify({ ...reply, object: 'chat.completion.chunk', ...chunk })}\n\n`);
      response.end('data: [DONE]\n\n');
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    transcript,
    get failure() { return failure; },
    get finished() { return finished; },
    get compactions() { return compactions; },
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}
