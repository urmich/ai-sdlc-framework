// A local stand-in for a language model. It contains no model: every reply comes
// from the test's script. The CLI itself runs each requested tool, hook and sub-agent.
import http from 'node:http';

export const callsOf = step => step.calls ?? (step.tool ? [step] : []);
export const text = content => typeof content === 'string' ? content :
  Array.isArray(content) ? content.map(part => part.text ?? (part.content === undefined ? '' : text(part.content))).join('\n') : '';

/**
 * A step names a tool with its arguments, several `calls` of tools at once, or a text. `fillContext: true` reports a
 * nearly full context window, so that the CLI compacts the conversation. `done: true`
 * marks the last step of the main agent.
 *
 * @param {object} options
 * @param {string} options.launchPrompt identifies the main agent's conversation
 * @param {(session) => AsyncGenerator} options.main yields the main agent's steps
 * @param {(conversation) => object} options.reviewer returns a sub-agent's next step
 * @param {object} options.protocol reads the requests of the CLI and writes the replies
 */
export async function startScriptedModel({ launchPrompt, main, reviewer, protocol }) {
  const transcript = [];
  let failure = null;
  let script = null;
  let finished = false;
  let compactions = 0;

  async function nextStep(body) {
    const conversation = protocol.read(body);
    const { kind, prompt, last, messages } = conversation;
    if (kind === 'other') return { text: 'Untitled' };
    if (kind === 'compaction') {
      compactions++;
      return { text: `<summary>The user wrote: ${launchPrompt}</summary>` };
    }
    // A reviewer gets the words of the user too, below the header of its task.
    const isMain = prompt.includes(launchPrompt) && !prompt.includes('[SDLC doc-review attempt: ');
    const entry = { agent: isMain ? 'main' : 'reviewer', last, messages: messages.length, step: null };
    transcript.push(entry);
    if (entry.agent === 'reviewer') entry.step = await reviewer(conversation);
    else {
      const started = script !== null;
      script ??= main(conversation);
      const { value } = await script.next(started ? last : undefined);
      finished ||= value?.done === true;
      entry.step = value ?? { text: 'The scripted session has ended.' };
    }
    return entry.step;
  }

  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', async () => {
      if (!protocol.isTurn(request.url)) {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(protocol.other(request.url)));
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
      const { whole, events } = protocol.reply(step, body, transcript.length);
      response.setHeader('content-type', body.stream ? 'text/event-stream' : 'application/json');
      response.end(body.stream ? events.join('') : JSON.stringify(whole));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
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
