// Runs the pinned Claude Code with this checkout's package, without credentials.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkspace as createCliWorkspace, openWindow, prepareTools as prepareCli, run } from '../cli-sessions/workspace.mjs';

const project = path.dirname(fileURLToPath(import.meta.url));
export const prepareTools = () => prepareCli({ project, packageName: '@anthropic-ai/claude-code' });

const KEY = 'sk-ant-fixture';

export async function createWorkspace(tools) {
  const workspace = await createCliWorkspace(tools,
    { directory: '.claude', variable: 'CLAUDE_CONFIG_DIR', installOptions: ['--host', 'claude'] });
  const { root, cliHome, repository } = workspace;
  await fs.mkdir(path.join(cliHome, 'agents'));
  await fs.writeFile(path.join(cliHome, 'agents', 'code-reviewer.md'),
    '---\nname: code-reviewer\ndescription: Judges code and technical documents\n---\nYou judge code and technical documents.\n');
  const binary = path.join(tools.modules, '@anthropic-ai', `claude-code-${process.platform}-${process.arch}`,
    process.platform === 'win32' ? 'claude.exe' : 'claude');
  const log = path.join(root, 'debug.log');
  const environment = modelUrl => ({ ...workspace.env, ANTHROPIC_BASE_URL: modelUrl, ANTHROPIC_API_KEY: KEY,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
    // Lets a container's administrator skip the permission prompts, as in a sandbox.
    IS_SANDBOX: '1' });
  const options = ['--dangerously-skip-permissions', '--debug-file', log];
  return {
    ...workspace,
    async hookLog() {
      const lines = (await fs.readFile(log, 'utf8').catch(() => '')).split('\n');
      return lines.filter(line => /hook/iu.test(line)).map(line => line.slice(0, 600));
    },
    // The commands of docs/installation/claude-code.md, from an ordinary checkout.
    start: ({ modelUrl, prompt, timeoutMs }) => run(binary, ['-p', prompt, ...options],
      { cwd: repository, timeoutMs, env: environment(modelUrl) }),
    // A session whose messages arrive one by one, like in a window, on every system.
    converse({ modelUrl, timeoutMs }) {
      const child = spawn(binary, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', ...options],
        { cwd: repository, env: environment(modelUrl), stdio: ['pipe', 'pipe', 'pipe'] });
      let output = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
      const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
      const closed = new Promise((resolve, reject) => {
        child.on('error', reject).on('close', code => { clearTimeout(timer); resolve({ code, output }); });
      });
      const send = value => child.stdin.write(`${JSON.stringify(value)}\n`);
      return {
        get running() { return child.exitCode === null; },
        type: message => send({ type: 'user', message: { role: 'user', content: message } }),
        interrupt: () => send({ type: 'control_request', request_id: 'interrupt', request: { subtype: 'interrupt' } }),
        close() { child.stdin.end(); return closed; },
      };
    },
    async openWindow({ modelUrl, prompt, timeoutMs, mode = ['--permission-mode', 'default'] }) {
      // What Claude Code asks on its first start in a folder.
      await fs.writeFile(path.join(cliHome, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark',
        customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] },
        projects: { [repository]: { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] } } }));
      return openWindow([binary, ...mode, '--debug-file', log, prompt],
        { cwd: repository, timeoutMs, env: { ...environment(modelUrl), TERM: 'xterm-256color' } });
    },
  };
}
