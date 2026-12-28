// Runs the pinned Copilot CLI with this checkout's package, without credentials.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkspace as createCliWorkspace, openWindow, prepareTools as prepareCli, run } from '../cli-sessions/workspace.mjs';

const project = path.dirname(fileURLToPath(import.meta.url));
export const prepareTools = () => prepareCli({ project, packageName: '@github/copilot' });

export async function createWorkspace(tools) {
  const workspace = await createCliWorkspace(tools, { directory: '.copilot', variable: 'COPILOT_HOME', installOptions: [] });
  const { root, env, cliHome, repository } = workspace;
  const loader = path.join(tools.modules, '@github', 'copilot', 'npm-loader.js');
  const options = ['--autopilot', '--yolo', '--log-level', 'debug', '--log-dir', path.join(root, 'logs')];
  const provider = modelUrl => ({ COPILOT_OFFLINE: 'true', COPILOT_PROVIDER_BASE_URL: `${modelUrl}/v1`, COPILOT_MODEL: 'scripted',
    COPILOT_PROVIDER_MAX_PROMPT_TOKENS: '120000', COPILOT_PROVIDER_MAX_OUTPUT_TOKENS: '8000' });
  return {
    ...workspace,
    // What Copilot logged about running the framework's hooks.
    async hookLog() {
      const logs = path.join(root, 'logs');
      const files = await fs.readdir(logs).catch(() => []);
      const lines = (await Promise.all(files.map(file => fs.readFile(path.join(logs, file), 'utf8')))).join('\n').split('\n');
      return lines.filter(line => /^\d{4}-.*hook/iu.test(line) && !/ \[rust:(?:events_engine|copilot_sdk)::/u.test(line))
        .map(line => line.length > 600 ? `${line.slice(0, 200)} ... ${line.slice(-400)}` : line);
    },
    // The commands of docs/usage/unattended.md, from an ordinary checkout.
    start({ modelUrl, prompt, timeoutMs }) {
      return run(process.execPath, [loader, ...options, '-p', prompt],
        { cwd: repository, timeoutMs, env: { ...env, ...provider(modelUrl) } });
    },
    // `attended` leaves the questions of the agent, and the permission for an unusual command, to the user.
    async openWindow({ modelUrl, prompt, timeoutMs, attended = false }) {
      // Copilot asks once whether it may work in a folder.
      await fs.writeFile(path.join(cliHome, 'config.json'), JSON.stringify({ trusted_folders: [repository] }));
      const permissions = ['--allow-all-paths', ...['write', 'shell(echo)', 'shell(git)', 'shell(git:*)', 'shell(mkdir)', 'shell(node)', 'shell(node:*)']
        .flatMap(tool => ['--allow-tool', tool])];
      return openWindow([process.execPath, loader, ...(attended ? [...options.slice(2), ...permissions] : options), '-i', prompt],
        { cwd: repository, timeoutMs, env: { ...env, ...provider(modelUrl), TERM: 'xterm-256color' } });
    },
  };
}
