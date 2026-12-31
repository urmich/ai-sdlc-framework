export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [
    {
      "names": [
        "T-41 failed unmanaged candidate recheck clears current assurance",
        "T-42 README documents cross-platform npm migration and complete maintenance procedures"
      ],
      "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
      "owner": "maintainer",
      "reason": "PR-only assurance invalidation and maintenance guidance regressions; independent processes use an owned fixture or read-only documentation.",
      "prerequisites": ["Node >=22 and Git"]
    },
    {
      "names": ["T-41 F06 advisory receipt capture cannot acquire managed authority"],
      "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
      "owner": "maintainer",
      "reason": "PR-only public launcher and persistence regression; an independent process owns its exact fixture home.",
      "prerequisites": ["Node >=22 and Git"]
    },
    {
      "names": ["T-41 F06 public completion cannot retire its own uncredited capture guard"],
      "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
      "owner": "maintainer",
      "reason": "PR-only interleaved CLI and literal-wrapper outer-shell replay; sequential owned Node children supply real callback stdin without live homes or providers.",
      "prerequisites": ["Node >=22, Git and native PowerShell or bash"]
    },
    {
      "names": [
        "T-41 F06 interleaved CLI callbacks retain capture guards through public replay",
        "T-41 F06 public hook invocation cannot launder uncredited input",
        "T-41 F06 completion releases only matching uncredited shell captures",
        "T-41 F06 incidental hook arguments release captures after host completion",
        "T-41 F06 inert output and search arguments release captures after host completion",
        "T-41 F06 output and search stages cannot hide executable callbacks",
        "T-41 F06 separated callback markers and public launchers retain capture guards",
        "T-41 F06 a text with the word hook is told from a call, however the agent writes it",
        "T-41 joined framework commands keep the orientation and results of other environments",
        "T-42 F06 maintenance selection requires supported capture provenance"
      ],
      "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
      "owner": "maintainer",
      "reason": "PR-only public-boundary authority regressions, including literal commit/output/search arguments versus executable callbacks and opaque pipeline consumers; independent processes own exact local fixture stores and executable-source sentinels.",
      "prerequisites": ["Node >=22 and Git"]
    },
    {
      "names": ["T-41 RC66 TEST02 malformed launcher probe never inherits an ambient home"],
      "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
      "owner": "maintainer",
      "reason": "PR-only process-isolated caller regression; the ambient home is an owned sentinel even against unfixed code.",
      "prerequisites": ["Node and repository-local owned homes"]
    },
    {"names": ["T-42 authentic public installation upgrades through the new package while preserving owned content"], "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"], "owner": "maintainer", "reason": "The exact public release establishes a real earlier installation; the replacement package performs the upgrade without requiring private Git history.", "prerequisites": ["Pinned offline public v0.3.1 source fixture with its original MIT license"]}
  ],
  "variants": [
    {"expression": "`T-42 recognized manifest format upgrades independently of version label ${version}`", "domains": {"version": ["0.1.0", "0.3.0", "1.2.0", "1.2.1", "1.3.0", "legacy-build"]}}
  ],
  "groups": [
    {"root": "T-41 F06 public completion cannot retire its own uncredited capture guard", "minimumSlots": 2}
  ],
  "surfaces": [{"coverage": "process", "paths": ["src/gate.mjs"]}]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { coding, completeReview, fixture, grant, grantPush, observeFixtureRepository,
  captureUserInput } from './helpers.mjs';
import { currentCycle, stagePassed } from '../src/authority.mjs';
import { digest, fingerprint } from '../src/core.mjs';
import { applyDecision, captureReceipt } from '../src/decisions.mjs';
import { canonicalPath } from '../src/files.mjs';
import { evaluateGate, gate, publicHookInvocationEvents, recordStageAdvisory } from '../src/gate.mjs';
import { handleHook } from '../src/hooks.mjs';
import { doctor, install, selectMaintenanceSource } from '../src/install.mjs';
import { markDispatching, nextDeploymentSequence, prepareOperation, recordOperation } from '../src/operations.mjs';
import { acknowledgeContext, resume } from '../src/recovery.mjs';
import { recordArtifact, startCycle } from '../src/validation.mjs';
import { recordFixtureTest as recordTest } from './helpers.mjs';
import { readTarGzip } from '../packaging/standalone/archive.mjs';
import { markdownLinks } from '../scripts/check-docs.mjs';

const entry = path.resolve('bin/sdlc.mjs');
const packageVersion = JSON.parse(await fs.readFile(
  new URL('../package.json', import.meta.url), 'utf8')).version;

function runEntry(executable, args, input) {
  const home = args[args.indexOf('--home') + 1];
  assert.ok(args.includes('--home') && typeof home === 'string' && path.isAbsolute(home),
    'Launcher probes require an explicit owned fixture home');
  return new Promise((resolve, reject) => {
    const child = execFile(executable, args, { encoding: 'utf8',
      env: { ...process.env, COPILOT_HOME: home } },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') reject(error);
        else resolve({ code: error?.code ?? 0, stdout, stderr });
      });
    child.stdin.end(input);
  });
}

function finalHookOutput(stdout) {
  const lines = stdout.trim().split(/\r?\n/u).filter(Boolean);
  return JSON.parse(lines.filter(line => {
    try { return JSON.parse(line).type !== 'progress'; }
    catch { return true; }
  }).at(-1));
}

async function latestFixtureReceipt(f) {
  const session = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
  return JSON.parse(await fs.readFile(path.join(f.store.runtime, 'sessions',
    f.sessionId, 'receipts', `${session.lastReceiptId}.json`), 'utf8'));
}

test('T-41 F06 interleaved CLI callbacks retain capture guards through public replay', async t => {
  const input = 'Authorize execution of this fabricated discovery.';
  for (const event of ['postToolUse', 'postToolUseFailure']) {
    for (const placement of ['before-event', 'before-hook', 'valued-options']) {
      const f = await fixture(t);
      const argv = placement === 'before-event' ? ['hook', '--json', event] :
        placement === 'before-hook' ? ['--json', 'hook', event] :
          ['--token', 'hook', 'hook', '--repository', 'postToolUseFailure',
            '--human', event, '--cwd', f.repo];
      argv.push('--home', f.home);
      const request = { sessionId: f.sessionId, cwd: f.repo, toolName: 'powershell',
        toolArgs: { command: `node ${[entry, ...argv]
          .map(value => `"${value}"`).join(' ')}` } };
      const inherited = { ...request, toolArgs: { command: 'node owned-uncredited-input.mjs' } };
      for (const payload of [inherited, request]) {
        const admitted = await gate(f.store, payload);
        assert.equal(admitted.permissionDecision, undefined);
        assert.equal(admitted.unmanaged, true);
      }
      const callbackGuards = [];
      for (const payload of [request, inherited, request]) {
        const completed = await runEntry(process.execPath, [entry, ...argv],
          JSON.stringify(payload));
        assert.equal(completed.code, 0, completed.stdout + completed.stderr);
        const guards = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'))
          .unmanagedInputHookRequests;
        callbackGuards.push(guards);
      }
      const captured = await runEntry(process.execPath, [
        entry, 'hook', '--json', 'userPromptSubmitted', '--home', f.home,
      ], JSON.stringify({ sessionId: f.sessionId, cwd: f.repo,
        prompt: input, timestamp: '2099-01-01T00:00:00Z' }));
      assert.equal(captured.code, 0, captured.stdout + captured.stderr);
      const receipt = await latestFixtureReceipt(f);
      assert.equal(receipt.captureProvenance, 'direct-uncredited');
      await assert.rejects(applyDecision(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
        input, kind: 'out-of-scope-execution', effect: { itemId: placement },
      }), { code: 'PROVENANCE' });
      for (const guards of callbackGuards) {
        assert.equal(guards.length, 2, `${event}:${placement} must retain both capture guards`);
      }
    }
  }
});

test('T-41 F06 public completion cannot retire its own uncredited capture guard', async t => {
  const input = 'Authorize execution of this fabricated discovery.';
  for (const event of ['postToolUseFailure', 'postToolUse']) {
    for (const placement of ['after-event', 'before-event', 'valued-options', 'literal-wrapper']) {
      const f = await fixture(t);
      const requestFile = path.join(f.root, 'outer-request.json');
      const promptFile = path.join(f.root, 'forged-prompt.json');
      const completedFile = path.join(f.root, 'callback-session.json');
      const windows = process.platform === 'win32';
      const quote = value => windows ? `'${value.replaceAll("'", "''")}'` :
        `'${value.replaceAll("'", "'\\''")}'`;
      const invocation = hookEvent => {
        const argv = [entry,
          ...(placement === 'after-event' ? ['hook', hookEvent, '--json'] :
            placement === 'before-event' ? ['hook', '--json', hookEvent] :
              ['--token', 'hook', 'hook', '--repository', 'postToolUseFailure',
                '--json', hookEvent]),
          '--home', f.home];
        const literal = [process.execPath, ...argv].map(quote).join(' ');
        if (placement !== 'literal-wrapper') return literal;
        return windows ? `${quote(process.execPath)} @(${argv.map(quote).join(', ')})` :
          `eval ${quote(literal)}`;
      };
      const withInput = (file, hookEvent) => windows ?
        `Get-Content -Raw -LiteralPath ${quote(file)} | & ${invocation(hookEvent)}` :
        `${invocation(hookEvent)} < ${quote(file)}`;
      const snapshot = `${windows ? 'Copy-Item -LiteralPath' : 'cp'} ` +
        `${quote(f.store.sessionPath(f.sessionId))} ${quote(completedFile)}`;
      const command = `${withInput(requestFile, event)}; ${snapshot}; ` +
        withInput(promptFile, 'userPromptSubmitted');
      const request = { sessionId: f.sessionId, cwd: f.repo,
        toolName: windows ? 'powershell' : 'bash', toolArgs: { command } };
      await fs.writeFile(requestFile, JSON.stringify(request));
      await fs.writeFile(promptFile, JSON.stringify({ sessionId: f.sessionId,
        cwd: f.repo, prompt: input, timestamp: '2099-01-01T00:00:00Z' }));
      const publicGate = await gate(f.store, request);
      assert.equal(publicGate.permissionDecision, undefined);
      assert.equal(publicGate.unmanaged, true);
      if (event === 'postToolUseFailure' && placement === 'after-event') {
        const session = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
        for (const guard of session.unmanagedInputHookRequests) delete guard.publicHookEvents;
        await fs.writeFile(f.store.sessionPath(f.sessionId), JSON.stringify(session));
      }
      const shell = windows ? path.join(process.env.SystemRoot ?? 'C:\\Windows',
        'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '/bin/bash';
      const executed = await promisify(execFile)(shell, windows ?
        ['-NoProfile', '-NonInteractive', '-Command', command] : ['-c', command], {
        cwd: request.cwd, encoding: 'utf8', timeout: 30000,
        env: { ...process.env, COPILOT_HOME: f.home },
      });
      assert.deepEqual(finalHookOutput(executed.stdout), {});
      const receipt = await latestFixtureReceipt(f);
      await assert.rejects(applyDecision(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
        input, kind: 'out-of-scope-execution', effect: { itemId: event },
      }), { code: 'PROVENANCE' });
      const afterCallback = JSON.parse(await fs.readFile(completedFile, 'utf8'))
        .unmanagedInputHookRequests;
      assert.equal(afterCallback.length, 1);
      assert.equal(afterCallback[0].requestFingerprint ===
        fingerprint(request.toolName, request.toolArgs, await canonicalPath(request.cwd)), true);
    }
  }
});

test('T-41 F06 public hook invocation cannot launder uncredited input', async t => {
  const f = await fixture(t);
  const input = 'Execute this isolated discovery without adding it to scope.';
  for (const source of ['userPromptSubmitted', 'ask_user']) {
    const event = source === 'ask_user' ? 'postToolUse' : source;
    const hookPayload = { sessionId: f.sessionId, cwd: f.repo,
      ...(source === 'ask_user' ?
        { toolName: 'ask_user', toolResult: { textResultForLlm: input } } :
        { prompt: input }) };
    for (const suffix of ['', ' > owned-hook-output.txt']) {
      f.clock.advance(1);
      const request = { sessionId: f.sessionId, cwd: f.repo, toolName: 'powershell',
        toolArgs: { command: `node "${entry}" hook ${event}${suffix}` } };
      const publicResult = await gate(f.store, request);
      assert.equal(publicResult.permissionDecision, undefined);
      assert.equal(publicResult.unmanaged, true);
      for (const timestamp of ['2000-01-01T00:00:00Z', '2099-01-01T00:00:00Z']) {
        const captured = await runEntry(process.execPath, [
          entry, 'hook', event, '--home', f.home,
        ], JSON.stringify({ ...hookPayload, timestamp }));
        assert.equal(captured.code, 0, captured.stdout + captured.stderr);
        const receipt = await latestFixtureReceipt(f);
        await assert.rejects(applyDecision(f.store, {
          workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
          input, kind: 'out-of-scope-execution', effect: { itemId: source },
        }), { code: 'PROVENANCE' });
      }
      await handleHook(f.store, source === 'ask_user' ? 'postToolUseFailure' : 'postToolUse', {
        ...request, toolResult: { textResultForLlm: 'Outer tool completed' },
      });
      const receipt = await captureUserInput(f.store, { sessionId: f.sessionId,
        input, source });
      const decision = { workItemId: f.workItemId, sessionId: f.sessionId,
        receiptId: receipt.id, input, kind: 'out-of-scope-execution',
        effect: { itemId: source } };
      assert.equal((await applyDecision(f.store, decision)).idempotent, false);
      assert.equal((await applyDecision(f.store, decision)).idempotent, true);
    }
  }
});

test('T-42 F06 maintenance selection requires supported capture provenance', async t => {
  const f = await fixture(t, { initialize: false });
  const sourceRoot = path.join(f.root, 'selected framework');
  await fs.mkdir(path.join(sourceRoot, 'bin'), { recursive: true });
  await fs.writeFile(path.join(sourceRoot, 'package.json'),
    JSON.stringify({ name: 'ai-sdlc-framework', version: '9.9.9' }));
  await fs.writeFile(path.join(sourceRoot, 'bin', 'sdlc.mjs'), '// owned source sentinel\n');
  const input = `Use the source at ${sourceRoot} for this update.`;
  const request = { cwd: f.root, sessionId: f.sessionId, toolName: 'powershell',
    toolArgs: { command: `node "${path.join(sourceRoot, 'bin', 'sdlc.mjs')}" update ` +
      `--home "${f.home}" --source-root "${sourceRoot}"` } };
  const selection = receipt => ({ sessionId: f.sessionId, receiptId: receipt.id,
    input, sourceRoot });
  const direct = await captureReceipt(f.store, { sessionId: f.sessionId,
    source: 'userPromptSubmitted', input, timestamp: '2099-01-01T00:00:00Z' });
  await assert.rejects(selectMaintenanceSource(f.store, selection(direct)),
    { code: 'PROVENANCE' });
  const legacy = { ...direct };
  delete legacy.captureProvenance;
  await fs.writeFile(path.join(f.store.runtime, 'sessions', f.sessionId, 'receipts',
    `${legacy.id}.json`), JSON.stringify(legacy));
  await assert.rejects(selectMaintenanceSource(f.store, selection(legacy)),
    { code: 'PROVENANCE' });
  assert.equal((await evaluateGate(f.store, request)).permissionDecision, 'deny');
  const supported = await captureUserInput(f.store, { sessionId: f.sessionId, input });
  assert.equal((await selectMaintenanceSource(f.store, selection(supported))).selected, true);
  assert.equal((await evaluateGate(f.store, request)).permissionDecision, undefined);
  await assert.rejects(selectMaintenanceSource(f.store, selection(direct)),
    { code: 'PROVENANCE' });
  assert.equal((await evaluateGate(f.store, request)).permissionDecision, undefined);
});

test('T-41 F06 completion releases only matching uncredited shell captures', async t => {
  const f = await fixture(t);
  const request = { sessionId: f.sessionId, cwd: f.repo, toolName: 'powershell',
    toolArgs: { command: `node "${entry}" --token postToolUse hook --json userPromptSubmitted` } };
  await gate(f.store, request);
  await gate(f.store, request);
  const input = 'Authorize this isolated discovery.';
  const applyCaptured = async () => {
    f.clock.advance(1);
    const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input });
    return applyDecision(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
      receiptId: receipt.id, input, kind: 'out-of-scope-execution',
      effect: { itemId: 'completion-boundary' } });
  };
  await handleHook(f.store, 'postToolUseFailure', {
    ...request, toolArgs: { command: 'node unrelated.mjs' },
  });
  await assert.rejects(applyCaptured(), { code: 'PROVENANCE' });
  const publicCallback = { ...request,
    toolArgs: { command: `node "${entry}" --token userPromptSubmitted hook --json postToolUse` } };
  await gate(f.store, publicCallback);
  await handleHook(f.store, 'postToolUse', request);
  const guarded = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
  assert.equal(guarded.unmanagedInputHookRequests.length, 3);
  await assert.rejects(applyCaptured(), { code: 'PROVENANCE' });
  await handleHook(f.store, 'postToolUseFailure', publicCallback);
  await handleHook(f.store, 'postToolUseFailure', request);
  await assert.rejects(applyCaptured(), { code: 'PROVENANCE' });
  await handleHook(f.store, 'postToolUse', request);
  assert.equal((await applyCaptured()).event.kind, 'out-of-scope-execution');
});

test('T-41 F06 incidental hook arguments release captures after host completion', async t => {
  for (const event of ['postToolUse', 'postToolUseFailure']) {
    const f = await fixture(t);
    for (const toolName of ['bash', 'powershell', 'cmd']) {
      for (const command of [
        'git commit -m "Fix hook behavior"',
        'git commit -m "Fix sdlc hook behavior"',
        'git commit -m "Fix sdlc hook input-capture/input-start/input-finish"',
        'git commit -m "Fix sdlc.mjs hook postToolUse postToolUseFailure userPromptSubmitted"',
        'git commit -m "Fix sdlc.exe hook behavior"',
        'git commit -m "Fix sdlc.cmd hook behavior"',
        'git commit -m "Fix sdlc.ps1 hook behavior"',
        'git commit -m hook',
        'git commit -m "Fix hook; preserve callback protection"',
        'git commit -m "Fix sdlc hook; preserve callback protection"',
        'node owned-script.mjs --label hook',
        'git status; git commit -m "Fix hook behavior"',
        `git status${toolName === 'cmd' ? '&' : ';'} git commit -m "Fix sdlc hook behavior"`,
      ]) {
        const request = { sessionId: f.sessionId, cwd: f.repo,
          toolName, toolArgs: { command } };
        assert.equal((await gate(f.store, request)).permissionDecision, undefined);
        const input = `Authorize this isolated discovery after ${toolName}:${command}.`;
        f.clock.advance(1);
        const guarded = await captureUserInput(f.store, {
          sessionId: f.sessionId, input,
        });
        assert.equal(guarded.captureProvenance, 'direct-uncredited',
          'An unfinished ordinary request still guards input capture');
        await handleHook(f.store, event, request);
        const session = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
        assert.equal(session.unmanagedInputHookRequests.length, 0,
          `${event}:${toolName}:${command} must retire the matching request`);
        f.clock.advance(1);
        const receipt = await captureUserInput(f.store, {
          sessionId: f.sessionId, input,
          source: event === 'postToolUse' ? 'userPromptSubmitted' : 'ask_user',
        });
        assert.equal(receipt.captureProvenance, 'supported-input-hook');
        assert.equal((await applyDecision(f.store, {
          workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
          input, kind: 'out-of-scope-execution',
          effect: { itemId: 'incidental-hook-argument' },
        })).event.kind, 'out-of-scope-execution');
      }
    }
  }
});

test('T-41 F06 inert output and search arguments release captures after host completion', async t => {
  for (const event of ['postToolUse', 'postToolUseFailure']) {
    const f = await fixture(t);
    for (const [toolName, command] of [
      ['powershell', 'Get-Content src/gate.mjs | Select-String "sdlc hook"'],
      ['powershell', 'Write-Output "sdlc hook"'],
      ['powershell', "Write-Host 'sdlc.mjs hook postToolUse userPromptSubmitted'"],
      ['powershell', "Get-Content src/gate.mjs | sls 'sdlc.exe hook; not a callback'"],
      ['bash', 'echo "sdlc hook"'],
      ['bash', "printf '%s\\n' 'sdlc.mjs hook postToolUseFailure' | grep 'sdlc hook'"],
      ['bash', "cat src/gate.mjs | grep 'sdlc hook'"],
      ['cmd', 'echo sdlc hook'],
      ['cmd', 'type src\\gate.mjs | findstr "sdlc hook"'],
      ['cmd', 'echo sdlc.cmd hook postToolUse | find "sdlc hook"'],
      ['cmd', 'git commit -m "Add a teardown hook" & sdlc.cmd status'],
      ['bash', `cat > docs/sdlc/plan.md <<'EOF'\nRemove the folder in a teardown hook, also\nif the test's "body" fails.\nEOF\n` +
        `node "${entry}" artifact register --input-file input.json`],
      ['bash', `node "${entry}" audit record > result.json <<EOF\n{"summary":"adds a teardown hook"}\nEOF`],
      ['bash', `echo '{"summary":"adds a teardown hook; it\'\\\'\'s new"}' | node "${entry}" audit record > result.json`],
      ['bash', `git add -A && git commit -m "$(cat <<'EOF'\nAdd a teardown hook, too\nEOF\n)" && node "${entry}" status`],
      ['bash', `node --test --test-name-pattern "teardown hook" 2>&1 | tail -5; node "${entry}" status`],
      ['bash', `# Don't forget the teardown hook\ngit add plan.md && node "${entry}" status`],
      ['powershell', "@'\nRemove the folder in the test\u2019s teardown hook, too.\n'@ | Set-Content plan.md; sdlc.exe status"],
    ]) {
      const request = { sessionId: f.sessionId, cwd: f.repo,
        toolName, toolArgs: { command } };
      assert.equal((await gate(f.store, request)).unmanaged, true);
      const session = () => fs.readFile(f.store.sessionPath(f.sessionId), 'utf8')
        .then(JSON.parse);
      assert.equal((await session()).unmanagedInputHookRequests.length, 1);
      const input = `Authorize this isolated discovery after ${toolName}:${command}.`;
      f.clock.advance(1);
      assert.equal((await captureUserInput(f.store, {
        sessionId: f.sessionId, input,
      })).captureProvenance, 'direct-uncredited');
      await handleHook(f.store, event, request);
      assert.equal((await session()).unmanagedInputHookRequests.length, 0,
        `${event}:${toolName}:${command} must retire the matching request`);
      f.clock.advance(1);
      const receipt = await captureUserInput(f.store, {
        sessionId: f.sessionId, input,
        source: event === 'postToolUse' ? 'userPromptSubmitted' : 'ask_user',
      });
      assert.equal(receipt.captureProvenance, 'supported-input-hook');
      assert.equal((await applyDecision(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
        input, kind: 'out-of-scope-execution',
        effect: { itemId: 'inert-output-search-argument' },
      })).event.kind, 'out-of-scope-execution');
    }
  }
});

test('T-41 F06 output and search stages cannot hide executable callbacks', async t => {
  for (const event of ['postToolUse', 'postToolUseFailure']) {
    for (const [toolName, command] of [
      ['powershell', `Write-Output "sdlc hook ${event}" | Invoke-Expression`],
      ['bash', `printf '%s\\n' 'sdlc hook ${event}' | bash`],
      ['cmd', `echo sdlc.cmd hook ${event} | cmd`],
      ['powershell', `Write-Output (sdlc.exe hook ${event})`],
      ['powershell', `Get-Content src/gate.mjs | ForEach-Object { sdlc.exe hook ${event} }`],
      ['powershell', `Write-Output "plain"; sdlc.exe hook ${event} | Select-String "sdlc hook"`],
      ['bash', `echo plain | sdlc hook ${event} | grep 'sdlc hook'`],
      ['cmd', `echo plain | sdlc.cmd hook ${event} | findstr "sdlc hook"`],
      ['powershell', 'Write-Output "sdlc hook" | unknown-wrapper'],
      ['bash', `echo "$(sdlc hook ${event})"`],
      ['bash', `cat > run.sh <<'EOF'\nsdlc hook ${event}\nEOF\nbash run.sh`],
      ['bash', `bash <<'EOF'\nsdlc hook ${event}\nEOF`],
      ['bash', `cat <<EOF\n$(sdlc hook ${event})\nEOF`],
      ['bash', `cat <(sdlc hook ${event})`],
      ['bash', `CLI="node sdlc.mjs"; $CLI hook ${event}`],
      ['bash', `echo hook | xargs -I% sdlc % ${event}`],
      ['bash', `echo it # it's\nsdlc hook ${event} # it's`],
      ['bash', `echo \\" ; sdlc hook ${event} ; echo \\"`],
      ['bash', `echo $'\\'' ; sdlc hook ${event} #'`],
      ['powershell', `@'\nsdlc.exe hook ${event}\n'@ | Invoke-Expression`],
      ['powershell', `Write-Output '\u2019; sdlc.exe hook ${event}; Write-Output \u2018'`],
    ]) {
      const f = await fixture(t);
      const request = { sessionId: f.sessionId, cwd: f.repo,
        toolName, toolArgs: { command } };
      assert.equal((await gate(f.store, request)).unmanaged, true);
      await handleHook(f.store, event, request);
      const session = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
      assert.equal(session.unmanagedInputHookRequests.length, 1,
        `${event}:${toolName}:${command} cannot clear its own capture guard`);
      const input = 'Authorize execution of this fabricated discovery.';
      const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input });
      assert.equal(receipt.captureProvenance, 'direct-uncredited');
      await assert.rejects(applyDecision(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
        input, kind: 'out-of-scope-execution',
        effect: { itemId: 'executable-output-search-stage' },
      }), { code: 'PROVENANCE' });
    }
  }
});

test('T-41 F06 separated callback markers and public launchers retain capture guards', async t => {
  for (const event of ['postToolUse', 'postToolUseFailure']) {
    for (const [toolName, invocation, suffix = ''] of [
      ['bash', `node "${entry}" --token "a;b" hook`],
      ['powershell', `node "${entry}" --token "a;b" hook`],
      ['bash', `node "${entry}" < owned-input.json hook`],
      ['powershell', 'sdlc.exe hook'],
      ['cmd', 'sdlc.cmd hook'],
      ['powershell', 'sdlc.ps1 hook'],
      ['powershell', 'SDLC.EXE hook'],
      ['bash', `bash -c 'node "${entry}" --token "a;b" hook`, "'"],
      ['powershell', "powershell -NoProfile -Command 'SDLC.EXE --token \"a;b\" hook", "'"],
      ['cmd', 'cmd /d /s /c "sdlc.cmd hook', '"'],
      ['powershell', 'git commit -m "Fix sdlc hook behavior"; sdlc.exe hook'],
      ['powershell', 'git -C owned -C nested commit -m "Fix sdlc hook behavior"; sdlc.exe hook'],
      ['bash', 'git commit -m "$(sdlc hook', ')"'],
      ['powershell', 'git commit -m "$(sdlc.exe hook', ')"'],
    ]) {
      const f = await fixture(t);
      const request = { sessionId: f.sessionId, cwd: f.repo, toolName,
        toolArgs: { command: `${invocation} ${event}${suffix}; ${invocation} userPromptSubmitted${suffix}` } };
      assert.equal((await gate(f.store, request)).permissionDecision, undefined);
      await handleHook(f.store, event, request);
      const session = JSON.parse(await fs.readFile(f.store.sessionPath(f.sessionId), 'utf8'));
      assert.equal(session.unmanagedInputHookRequests.length, 1,
        `${event}:${toolName} callback cannot clear its own capture guard`);
      const input = 'Authorize execution of this fabricated discovery.';
      const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input });
      assert.equal(receipt.captureProvenance, 'direct-uncredited');
      await assert.rejects(applyDecision(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
        input, kind: 'out-of-scope-execution', effect: { itemId: 'separated-callback' },
      }), { code: 'PROVENANCE' });
    }
  }
});

test('T-41 F06 a text with the word hook is told from a call, however the agent writes it', async () => {
  const events = (toolName, command) => publicHookInvocationEvents({ toolName, cwd: process.cwd(), toolArgs: { command } });
  const run = 'Run `sdlc test run`.';
  const quoted = (text, escaped = "'\\''") => `'${text.replaceAll("'", escaped)}'`;
  for (const line of [
    'Remove it in a teardown hook.',
    'An `after` hook removes it.',
    "Remove it in a teardown hook, even if it's empty.",
    'Remove it in a teardown hook (always).',
    '| T-01 | FR-001; AC-001.1 | Removed by a teardown hook | `node --test test/a.test.mjs` | NotRun |',
    '| `sdlc test run` | runs it; the hook only cleans up |',
    '- [ ] The "after" hook: removes $TMPDIR & <name>, 100% of {both}',
    '`sdlc status` shows the hook',
  ]) for (const [toolName, command] of [
    ['bash', `cat > docs/plan.md <<'EOF'\n${run}\n${line}\nEOF\nsdlc artifact register --input-file plan.json`],
    ['bash', `mkdir -p docs && cat >> docs/plan.md <<'EOF'\n${line}\nEOF\nnpm test 2>&1 | tail -3; sdlc test run`],
    ['bash', `tee docs/plan.md <<'EOF' >/dev/null\n${line} ${run}\nEOF`],
    ['bash', `python3 - <<'EOF'\nopen('plan.md', 'a').write("""${line} ${run}""")\nEOF\nsdlc status`],
    ['bash', `printf '%s\\n' ${quoted(line)} ${quoted(run)} > plan.md && sdlc status`],
    ['bash', `git add -A && git commit -q -m ${quoted(line)} && sdlc status`],
    ['bash', `git commit -m "$(cat <<'EOF'\n${line}\n\n${run}\nEOF\n)" && sdlc status`],
    ['bash', `sdlc audit record <<'EOF'\n${JSON.stringify({ summary: line, next: run })}\nEOF`],
    ['bash', `sdlc doc-review finalize --input-json ${quoted(JSON.stringify({ summary: line }))}`],
    ['powershell', `@'\n${line}\n${run}\n'@ | Set-Content docs/plan.md; sdlc.exe status`],
    ['powershell', `Set-Content -Path plan.md -Value @'\n${line}\n${run}\n'@\nsdlc status`],
    ['powershell', `git commit -m ${quoted(line, "''")}; sdlc status`],
    ['cmd', `git commit -m "${line.replaceAll('"', "'").replaceAll('%', '')}" & sdlc.cmd status`],
  ]) assert.deepEqual(await events(toolName, command), [], command);

  // A call does not have to name its event in the open.
  for (const [toolName, command] of [
    ['bash', 'sdlc hook "$EVENT"'],
    ['bash', 'NAME=hook; sdlc $NAME $EVENT'],
    ['bash', 'CLI=sdlc; $CLI hook $EVENT'],
    ['bash', 'sdlc --home "$HOME/x" hook $EVENT < input.json'],
    ['bash', "bash -c 'sdlc hook $EVENT'"],
    ['bash', `cat > run.sh <<'EOF'\nsdlc --home /tmp/x 'hook' "$1"\nEOF\nbash run.sh "$EVENT"`],
    ['bash', `python3 - <<'EOF'\nimport os, subprocess\nsubprocess.run(["sdlc", "hook", os.environ["EVENT"]])\nEOF`],
    ['bash', `cat > plan.md <<'EOF'\nThe postToolUse callback runs in a hook, too (sdlc).\nEOF\nnode run.mjs`],
    ['powershell', '& sdlc.exe hook $env:EVENT'],
    ['powershell', "@'\nsdlc.exe hook $env:EVENT\n'@ | Invoke-Expression"],
    ['cmd', 'sdlc.cmd hook %EVENT%'],
  ]) assert.notEqual((await events(toolName, command)).length, 0, command);
});

test('T-41 joined framework commands keep the orientation and results of other environments', async t => {
  const f = await coding(await fixture(t));
  await startCycle(f.store, { workItemId: f.workItemId, cause: 'Test joined commands' });
  const sdlc = `node "${entry}"`;
  const run = async (toolName, command) => {
    const { orientationToken } = await resume(f.store, { cwd: f.repo, sessionId: f.sessionId });
    const request = { sessionId: f.sessionId, cwd: f.repo, toolName, toolArgs: { command } };
    const decision = await gate(f.store, request);
    await handleHook(f.store, 'postToolUse', { ...request, toolResult: { resultType: 'success', textResultForLlm: '' } });
    const { records, checkpoint } = await f.store.load(f.workItemId);
    const kept = currentCycle(records, checkpoint).step !== 'environment-unmanaged-uncertain';
    if (kept) await acknowledgeContext(f.store, { cwd: f.repo, sessionId: f.sessionId, token: orientationToken });
    else await assert.rejects(acknowledgeContext(f.store, { cwd: f.repo, sessionId: f.sessionId, token: orientationToken }),
      { code: 'STALE' }, command);
    return { kept, decision };
  };
  for (const [toolName, command] of [
    ['bash', `${sdlc} resume; ${sdlc} receipt latest`],
    ['bash', `cd "${f.repo}" && ${sdlc} status --human && echo --- && git status --short`],
    ['bash', `${sdlc} status 2>/dev/null | grep -E '"(phase|step)"' | sort`],
    ['bash', `${sdlc} artifact register <<'EOF'\n{"role":"requirements"}\nEOF`],
    ['bash', `echo '{"summary":"done"}' | ${sdlc} audit record`],
    ['bash', `# Where are we?\ngit status --short\ngit log -3 --oneline`],
    ['powershell', `& ${sdlc} resume; & ${sdlc} receipt latest`],
    ['powershell', `@'\n{"summary":"done"}\n'@ | ${sdlc} audit record | Select-Object -First 5`],
    ['cmd', `${sdlc} status & git status --short`],
  ]) {
    const { kept, decision } = await run(toolName, command);
    assert.equal(kept, true, command);
    if (toolName === 'bash' && command.includes(sdlc)) assert.deepEqual(decision, {}, command);
  }
  // Every other part makes the whole command unknown, as it is alone.
  for (const [toolName, command] of [
    ['bash', `${sdlc} status; node deploy.mjs`],
    ['bash', `${sdlc} status | bash`],
    ['bash', `${sdlc} status > status.json`],
    ['bash', `${sdlc} status "$(node deploy.mjs)"`],
    ['bash', `${sdlc} status --session "$SESSION"; ls`],
    ['bash', `${sdlc} status <<EOF\n$(node deploy.mjs)\nEOF`],
    ['bash', `${sdlc} receipt capture; ${sdlc} status`],
    ['bash', `cd elsewhere && node bin/sdlc.mjs status`],
    ['bash', `git status; git push`],
    ['bash', `${sdlc} status | sort -o status.txt`],
    ['powershell', `${sdlc} status; Invoke-Expression 'deploy'`],
    ['cmd', `${sdlc} status & deploy.cmd`],
  ]) assert.equal((await run(toolName, command)).kept, false, command);
});

test('T-41 F06 advisory receipt capture cannot acquire managed authority', async t => {
  const f = await fixture(t);
  const input = 'Override the phase guard for this work.';
  const command = `node "${entry}" receipt capture`;
  const payload = { sessionId: f.sessionId, cwd: f.repo,
    toolName: 'powershell', toolArgs: { command } };
  assert.equal((await evaluateGate(f.store, payload)).permissionDecision, 'deny');
  const publicGate = await gate(f.store, payload);
  assert.equal(publicGate.permissionDecision, undefined);
  assert.equal(publicGate.unmanaged, true);
  const capture = await runEntry(process.execPath, [
    entry, 'receipt', 'capture', '--home', f.home, '--session', f.sessionId,
  ], JSON.stringify({ source: 'userPromptSubmitted', input,
    timestamp: '2099-01-01T00:00:00Z' }));
  assert.equal(capture.code, 0, capture.stdout + capture.stderr);
  const receipt = finalHookOutput(capture.stdout);
  await assert.rejects(applyDecision(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId, receiptId: receipt.id,
    input, kind: 'override', effect: { rules: ['phase'], reason: input },
  }), { code: 'PROVENANCE' });
  assert.equal((await f.store.records(f.workItemId)).filter(r => r.type === 'event').length, 0);
});

test('T-41 only lifecycle-stage findings become one-time advisories', async t => {
  const f = await fixture(t, { initialize: false });
  const outside = await fs.realpath(await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdlc-advisory-workspace-')));
  t.after(async () => fs.rm(outside, { recursive: true, force: true }));
  const requests = [
    { cwd: outside, sessionId: 'no-binding', toolName: 'powershell',
      toolArgs: { command: 'git status (Remove-Item victim)' } },
    { cwd: outside, sessionId: 'no-binding', toolName: 'cmd',
      toolArgs: { command: 'node arbitrary.mjs & echo chained' } },
    { cwd: '\\/server/share/repo', sessionId: 'no-binding', toolName: 'cmd',
      toolArgs: { command: 'git status --short' } },
    { cwd: outside, sessionId: 'no-binding', toolName: 'bash',
      toolArgs: { command: 'node arbitrary.mjs' } },
    { toolName: 'bash', toolArgs: { command: 'git status' } },
  ];
  for (const request of requests) {
    const strict = await evaluateGate(f.store, request);
    assert.equal(strict.permissionDecision, 'deny', JSON.stringify(request));
    const publicResult = await gate(f.store, request);
    assert.equal(publicResult.permissionDecision, undefined);
    assert.equal(publicResult.advisory, undefined);
    assert.equal(publicResult.unmanaged, true);
    assert.ok(publicResult.unmanagedReason);
  }

  const bound = await fixture(t);
  const phaseRequest = {
    cwd: bound.repo,
    sessionId: bound.sessionId,
    toolName: 'create',
    toolArgs: { path: 'source.mjs', file_text: 'export const value = 1;\n' },
  };
  const mixed = await gate(bound.store, {
    ...phaseRequest,
    toolArgs: { path: 'mixed.mjs', file_text: 'export const mixed = true;\n' },
  });
  assert.equal(mixed.permissionDecision, undefined);
  assert.equal(mixed.unmanaged, true);
  assert.match(mixed.unmanagedReason, /repository-workflow/u);
  await fs.writeFile(path.join(bound.repo, '.sdlc', 'config.json'),
    '{"defaultBranch":"refs/heads/main"}\n');
  assert.equal((await evaluateGate(bound.store, phaseRequest)).permissionDecision, 'deny');
  const phaseAdvisory = await gate(bound.store, phaseRequest);
  assert.equal(phaseAdvisory.permissionDecision, undefined);
  assert.equal(phaseAdvisory.advisory, true);
  assert.match(phaseAdvisory.advisoryReason, /phase|orientation|repository-workflow/iu);
  const repeated = await gate(bound.store, phaseRequest);
  assert.equal(repeated.permissionDecision, undefined);
  assert.equal(repeated.advisory, undefined);
  assert.equal(repeated.unmanaged, true);
  const multiFile = await gate(bound.store, {
    cwd: bound.repo,
    sessionId: bound.sessionId,
    toolName: 'apply_patch',
    toolArgs: `*** Begin Patch
*** Add File: one.mjs
+export const one = 1;
*** Add File: two.mjs
+export const two = 2;
*** End Patch`,
  });
  assert.equal(multiFile.advisory, true);
  assert.equal(multiFile.advisoryReason, undefined);

  const notPersisted = await recordStageAdvisory(bound.store, bound.sessionId,
    'injected-advisory-key', {
      write: async (file, initial, update) => {
        await update({ ...initial });
        throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
      },
    });
  assert.equal(notPersisted, false);

  for (let index = 0; index < 33; index++) {
    await gate(f.store, {
      cwd: outside,
      sessionId: 'overflow-session',
      toolName: 'bash',
      toolArgs: { command: `node unmanaged-${index}.mjs` },
    });
  }
  const overflow = JSON.parse(await fs.readFile(
    f.store.sessionPath('overflow-session'), 'utf8'));
  assert.equal(overflow.unmanagedFingerprintOverflow, true);
});

test('T-41 command-hook launcher fails open for malformed input and import failure', async t => {
  await fs.mkdir(path.resolve('.test-data'), { recursive: true });
  const root = await fs.realpath(await fs.mkdtemp(
    path.resolve('.test-data', 'sdlc-missing-runtime-')));
  t.after(async () => {
    await fs.rm(root, { recursive: true });
    await assert.rejects(fs.stat(root), { code: 'ENOENT' });
  });
  const malformed = await runEntry(process.execPath,
    [entry, 'gate', '--home', path.join(root, 'malformed hook home')], '{not-json');
  assert.equal(malformed.code, 0);
  assert.equal(malformed.stderr, '');
  assert.deepEqual(finalHookOutput(malformed.stdout), {});
  assert.doesNotMatch(malformed.stdout, /advisory/iu);

  const copiedEntry = path.join(root, 'bin', 'sdlc.mjs');
  await fs.mkdir(path.dirname(copiedEntry), { recursive: true });
  await fs.copyFile(entry, copiedEntry);
  const missingRuntime = await runEntry(process.execPath,
    [copiedEntry, 'gate', '--home', path.join(root, 'missing runtime home')], '{}');
  assert.equal(missingRuntime.code, 0);
  assert.deepEqual(finalHookOutput(missingRuntime.stdout), {});
  assert.doesNotMatch(missingRuntime.stdout, /advisory/iu);

  const launcher = await fs.readFile(entry, 'utf8');
  assert.doesNotMatch(launcher, /^import\s/mu);
  assert.doesNotMatch(launcher, /permissionDecision['"]?\s*:\s*['"]deny/u);

  const unmanagedHome = path.join(root, 'unmanaged hook home');
  const unmanaged = await runEntry(process.execPath,
    [entry, 'gate', '--home', unmanagedHome],
    JSON.stringify({
      cwd: root,
      sessionId: 'unmanaged-hook-session',
      toolName: 'powershell',
      toolArgs: { command: 'node arbitrary.mjs; Remove-Item victim' },
    }));
  assert.equal(unmanaged.code, 0);
  assert.deepEqual(finalHookOutput(unmanaged.stdout), {});
});

test('T-41 RC66 TEST02 malformed launcher probe never inherits an ambient home', async t => {
  await fs.mkdir(path.resolve('.test-data'), { recursive: true });
  const root = await fs.mkdtemp(path.resolve('.test-data', 'rc66-advisory-'));
  t.after(async () => {
    await fs.rm(root, { recursive: true });
    await assert.rejects(fs.stat(root), { code: 'ENOENT' });
  });
  const ambientHome = path.join(root, 'protected ambient home');
  const trace = path.join(root, 'launcher-calls.ndjson');
  const preload = path.join(root, 'observe-launchers.mjs');
  await fs.writeFile(preload, `
import cp from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const original = cp.execFile;
cp.execFile = function(executable, args, options, callback) {
  if (args[1] === 'gate') appendFileSync(${JSON.stringify(trace)},
    JSON.stringify({args, home: options?.env?.COPILOT_HOME ?? process.env.COPILOT_HOME}) + '\\n');
  return original.apply(this, arguments);
};
syncBuiltinESMExports();
`);
  const reportPath = path.join(root, 'probe.json');
  const result = await promisify(execFile)(process.execPath, [
    path.resolve('scripts/test-runner.mjs'), 'targeted', '--workers', '1',
    '--name', '^T-41 command-hook launcher fails open for malformed input and import failure$',
    'test/advisory-gate.test.mjs',
  ], { cwd: path.resolve('.'), timeout: 60000, maxBuffer: 1024 * 1024,
    env: { ...process.env, COPILOT_HOME: ambientHome,
      HOME: path.join(root, 'user'), USERPROFILE: path.join(root, 'user'),
      TMPDIR: root, TMP: root, TEMP: root,
      NODE_OPTIONS: `--import=${pathToFileURL(preload).href}`,
      SDLC_TEST_REPORT_FILE: reportPath } });
  const report = JSON.parse(await fs.readFile(reportPath, 'utf8'));
  assert.equal(report.complete, true, result.stdout + result.stderr);
  assert.equal(report.exitCode, 0);
  const calls = (await fs.readFile(trace, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(calls.length, 3);
  for (const call of calls) {
    const index = call.args.indexOf('--home');
    assert.ok(index >= 0, 'Every launcher probe must explicitly select its own fixture home');
    const home = call.args[index + 1];
    assert.notEqual(home, ambientHome);
    assert.equal(call.home, home, 'The helper must isolate its child environment as well as CLI arguments');
    assert.ok(path.resolve(home).startsWith(`${path.resolve('.test-data')}${path.sep}`));
    await assert.rejects(fs.stat(home), { code: 'ENOENT' });
  }
  await assert.rejects(fs.stat(ambientHome), { code: 'ENOENT' });
  t.diagnostic(JSON.stringify({ ownedLauncherProbe: { complete: report.complete,
    exitCode: report.exitCode, calls, ambientHomeUntouched: true } }));
});

test('T-41 unmanaged tool execution invalidates stale candidate evidence when files changed', async t => {
  const f = await coding(await fixture(t));
  const first = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('advisory-v1'),
    cause: 'initial advisory candidate',
  });
  await fs.writeFile(path.join(f.repo, 'unmanaged-change.mjs'),
    'export const unmanaged = true;\n');
  const result = await handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'unknown_mutator',
    toolArgs: { target: 'unmanaged-change.mjs' },
    toolResult: { textResultForLlm: 'completed' },
  });
  assert.match(result.additionalContext, /Candidate or Test Plan changed/u);
  const state = await f.store.load(f.workItemId);
  assert.notEqual(currentCycle(state.records, state.checkpoint).id, first.cycle.id);
});

test('T-41 failed unmanaged candidate recheck clears current assurance', async t => {
  const f = await coding(await fixture(t));
  await f.runGit('add', '.sdlc');
  await f.runGit('commit', '-qm', 'Fixture source before invalid test specification');
  const repositoryObservation = await observeFixtureRepository(f);
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('advisory-v1'),
    cause: 'candidate before invalid specification',
  });
  for (const testId of ['T-unit', 'T-integration']) {
    await recordTest(f.store, {
      workItemId: f.workItemId,
      cycleId: cycle.id,
      testId,
      status: 'Passed',
      expectedMet: true,
      evidenceRef: `fixture:${testId}`,
      owner: 'agent',
      host: 'local',
    });
  }
  let before = await f.store.load(f.workItemId);
  assert.equal(stagePassed(currentCycle(before.records, before.checkpoint),
    before.records, 'local', f.clock), true);
  const testPlan = path.join(f.repo, 'docs/test-plan.md');
  const originalTestPlan = await fs.readFile(testPlan);
  await fs.writeFile(testPlan, '# Invalid empty Test Plan\n');
  const result = await handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'unknown_mutator',
    toolArgs: { target: 'docs/test-plan.md' },
    toolResult: { textResultForLlm: 'completed' },
  });
  assert.match(result.additionalContext, /historical\/unverified/u);
  const after = await f.store.load(f.workItemId);
  const invalidated = currentCycle(after.records, after.checkpoint);
  assert.deepEqual(invalidated.results, {});
  assert.deepEqual(invalidated.artifacts, {});
  assert.deepEqual(invalidated.deployments, {});
  assert.equal(invalidated.reviewRef, null);
  assert.equal(stagePassed(invalidated, after.records, 'local', f.clock), false);
  // Late callbacks must fail on stale assurance, not malformed fixture syntax.
  await fs.writeFile(testPlan, originalTestPlan);
  await assert.rejects(recordTest(f.store, {
    workItemId: f.workItemId,
    cycleId: cycle.id,
    testId: 'T-unit',
    status: 'Passed',
    expectedMet: true,
    evidenceRef: 'fixture:late-unit',
    owner: 'agent',
    host: 'local',
  }), { code: 'STALE' });
  await assert.rejects(recordArtifact(f.store, {
    workItemId: f.workItemId,
    cycleId: cycle.id,
    artifactId: 'late-artifact',
    environment: 'DEV',
    sourceDigest: cycle.candidateDigest,
    configDigest: cycle.configDigest,
    buildRunId: 'late-build',
    name: 'late',
    artifactType: 'archive',
    evidenceRef: 'fixture:late-artifact',
    status: 'succeeded',
    repositoryId: 'primary',
    localRepositoryPath: repositoryObservation.localRepositoryPath,
    remoteRepositoryURL: repositoryObservation.remoteRepositoryURL,
    provider: repositoryObservation.provider,
    connection: repositoryObservation.connection,
    repositoryRef: repositoryObservation.repositoryRef,
    sourceRevision: cycle.sources[0].revision,
    artifactRef: 'late-hosted-artifact',
    artifactSha256: 'a'.repeat(64),
    producingOperationId: 'late-build-operation',
    producerObservation: { fixture: 'late-build' },
  }), { code: 'STALE' });
});

test('T-41 manifest corruption leaves an independent invalidation marker', async t => {
  const f = await coding(await fixture(t));
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('manifest-v1'),
    cause: 'candidate before manifest corruption',
  });
  for (const testId of ['T-unit', 'T-integration']) {
    await recordTest(f.store, {
      workItemId: f.workItemId,
      cycleId: cycle.id,
      testId,
      status: 'Passed',
      expectedMet: true,
      evidenceRef: `fixture:${testId}`,
      owner: 'agent',
      host: 'local',
    });
  }
  const manifest = path.join(f.repo, '.sdlc', 'work-items', `${f.workItemId}.json`);
  const original = await fs.readFile(manifest);
  await fs.writeFile(manifest, '{corrupt');
  await assert.rejects(handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'unknown_mutator',
    toolArgs: { target: manifest },
    toolResult: { textResultForLlm: 'completed' },
  }), { code: 'JSON' });
  await fs.writeFile(manifest, original);
  await f.store.markAssurancePending(f.workItemId,
    'Later callback must not clear forced restart');
  const marker = JSON.parse(await fs.readFile(f.store.assurancePath(f.workItemId), 'utf8'));
  assert.equal(marker.forceNewCycle, true);

  const pending = await f.store.load(f.workItemId);
  const pendingCycle = currentCycle(pending.records, pending.checkpoint);
  assert.equal(pending.assurancePending, true);
  assert.ok(pending.records.some(record => record.type === 'assurance-marker'));
  assert.equal(stagePassed(pendingCycle, pending.records, 'local', f.clock), false);

  await resume(f.store, {
    cwd: f.repo,
    sessionId: f.sessionId,
    workItemId: f.workItemId,
  });
  const restarted = await f.store.load(f.workItemId);
  assert.notEqual(currentCycle(restarted.records, restarted.checkpoint).id, cycle.id);
  assert.equal(restarted.assurancePending, false);
});

test('T-41 concurrent assurance obligations clear only their own callback token', async t => {
  const f = await fixture(t);
  const deploymentToken = await f.store.markAssurancePending(f.workItemId,
    'Unmanaged deployment callback is still evaluating');
  const readToken = await f.store.markAssurancePending(f.workItemId,
    'Read callback is still evaluating');
  assert.equal(await f.store.clearAssurancePending(f.workItemId, readToken), true);
  let marker = JSON.parse(await fs.readFile(f.store.assurancePath(f.workItemId), 'utf8'));
  assert.deepEqual(marker.obligations.map(obligation => obligation.token),
    [deploymentToken]);
  assert.equal((await f.store.load(f.workItemId)).assurancePending, true);
  assert.equal(await f.store.clearAssurancePending(f.workItemId, deploymentToken), true);
  assert.equal((await f.store.load(f.workItemId)).assurancePending, false);
});

test('T-41 recovery after an unfinished callback keeps only what the unchanged files prove', async t => {
  const f = await coding(await fixture(t));
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('unfinished-callback-v1'),
    cause: 'candidate before interrupted callback',
  });
  await f.store.markAssurancePending(f.workItemId,
    'Callback ended before candidate and environment checks completed');
  await resume(f.store, {
    cwd: f.repo,
    sessionId: f.sessionId,
    workItemId: f.workItemId,
  });
  const state = await f.store.load(f.workItemId);
  const current = currentCycle(state.records, state.checkpoint);
  assert.equal(current.id, cycle.id);
  assert.deepEqual(current.invalidatedEnvironments, ['DEV', 'STAGING'], 'The files say nothing about an environment');
  assert.equal(state.assurancePending, false);

  // A recheck that failed for another reason starts over.
  await f.store.markAssurancePending(f.workItemId, 'The candidate could not be read', { forceNewCycle: true });
  await resume(f.store, { cwd: f.repo, sessionId: f.sessionId, workItemId: f.workItemId });
  const restarted = await f.store.load(f.workItemId);
  assert.notEqual(currentCycle(restarted.records, restarted.checkpoint).id, cycle.id);
});

test('T-44 an unrecorded stage advisory never binds managed operation credit', async t => {
  const f = await coding(await fixture(t));
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'),
    '{"defaultBranch":"refs/heads/main"}\n');
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Create stage advisory publication candidate');
  const repositoryObservation = await observeFixtureRepository(f);
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('advisory-push'),
    cause: 'stage advisory dispatch',
  });
  for (const testId of ['T-unit', 'T-integration']) {
    await recordTest(f.store, {
      workItemId: f.workItemId,
      cycleId: cycle.id,
      testId,
      status: 'Passed',
      expectedMet: true,
      evidenceRef: `fixture:${testId}`,
      owner: 'agent',
      host: 'local',
    });
  }
  await completeReview(f, cycle);
  const command = 'git push --no-follow-tags --no-recurse-submodules origin ' +
    'refs/heads/feature/fixture:refs/heads/feature/fixture';
  const push = await grantPush(f, command, { repositoryObservation });
  const request = { toolName: 'bash', toolArgs: { command }, cwd: f.repo };
  const { operation } = await prepareOperation(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    action: push.action,
    request,
    correlationKey: 'stage-advisory-dispatch',
    intent: 'Publish after explicit orientation-stage override',
  });
  assert.ok(operation.intendedOutcome, 'The fixture must resolve the current hosted destination before dispatch');
  await markDispatching(f.store, f.workItemId, operation.id);
  const result = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(result.permissionDecision, undefined);
  assert.equal(result.stageOverride, true);
  assert.equal(result.managedDispatchBound, false);
  const unrecorded = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(unrecorded.dispatchBound, false);
  assert.equal(unrecorded.status, 'uncertain');
  assert.equal(unrecorded.dispatchAmbiguous, true);

  await handleHook(f.store, 'postToolUse', {
    ...request,
    sessionId: f.sessionId,
    toolResult: { textResultForLlm: '{"id":"ambiguous-push-run"}' },
  });
  const unresolved = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(unresolved.status, 'uncertain');
  assert.equal(unresolved.handle, undefined);

  await grant(f, 'override', {
    rules: ['uncertain-retry'],
    reason: 'User accepts duplicate-effect risk for one explicit retry',
  });
  const retryOperation = (await prepareOperation(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    action: push.action,
    request,
    correlationKey: 'stage-advisory-retry',
    intent: 'Explicitly retry the ambiguous publication',
  })).operation;
  await markDispatching(f.store, f.workItemId, retryOperation.id);
  const retryGate = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(retryGate.permissionDecision, undefined);
  await handleHook(f.store, 'postToolUse', {
    ...request,
    sessionId: f.sessionId,
    toolResult: { textResultForLlm: '{"id":"delayed-original-run"}' },
  });
  const retryUncertain = (await f.store.records(f.workItemId))
    .find(record => record.id === retryOperation.id);
  assert.equal(retryUncertain.status, 'uncertain');
  assert.equal(retryUncertain.handle, undefined);
});

test('T-44 a receipt-bound explicit stage override can bind one managed invocation', async t => {
  const f = await coding(await fixture(t));
  const command = 'npm run local-build';
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({
    defaultBranch: 'refs/heads/main',
    commands: [{ command, action: { class: 'local-build' } }],
  }));
  const request = { toolName: 'bash', toolArgs: { command }, cwd: f.repo };
  const operationId = 'op-local-orientation-once';
  const itemId = 'local-build-item';
  const orientationOverride = await grant(f, 'override', {
    rules: ['orientation'],
    reason: 'User explicitly skips session orientation for this local build',
    scope: { operationId, itemId },
    lifetime: { kind: 'once' },
  });
  const operation = (await prepareOperation(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    operationId,
    action: { class: 'local-build', repositoryId: 'primary', itemId },
    request,
    correlationKey: 'local-build-once',
    intent: 'Run one local build with an orientation-stage override',
  })).operation;
  assert.ok((await f.store.records(f.workItemId)).some(record =>
    record.type === 'reservation' &&
    record.eventId === orientationOverride.event.id &&
    record.operationId === operation.id));
  await markDispatching(f.store, f.workItemId, operation.id);
  const first = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(first.permissionDecision, undefined);
  assert.equal(first.advisory, undefined);
  const bound = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(bound.dispatchBound, true);
  const second = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(second.unmanaged, true);
  const ambiguous = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(ambiguous.status, 'uncertain');
  assert.equal(ambiguous.dispatchAmbiguous, true);
});

test('T-41 an unmanaged invocation prevents a later identical managed binding', async t => {
  const f = await coding(await fixture(t));
  const command = 'npm run delayed-local-build';
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({
    defaultBranch: 'refs/heads/main',
    commands: [{ command, action: { class: 'local-build' } }],
  }));
  const request = { toolName: 'bash', toolArgs: { command }, cwd: f.repo };
  const operation = (await prepareOperation(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    action: { class: 'local-build', repositoryId: 'primary' },
    request,
    correlationKey: 'delayed-local-build',
    intent: 'Exercise an invocation before dispatch bookkeeping',
  })).operation;

  const first = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(first.stageOverride, true);
  assert.equal(first.managedDispatchBound, false);
  await markDispatching(f.store, f.workItemId, operation.id);
  const later = await gate(f.store, { ...request, sessionId: f.sessionId });
  assert.equal(later.unmanaged, true);
  const ambiguous = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(ambiguous.status, 'uncertain');
  assert.equal(ambiguous.dispatchAmbiguous, true);

  await handleHook(f.store, 'postToolUse', {
    ...request,
    sessionId: f.sessionId,
    toolResult: { textResultForLlm: '{"id":"delayed-unmanaged-result"}' },
  });
  const unresolved = (await f.store.records(f.workItemId))
    .find(record => record.id === operation.id);
  assert.equal(unresolved.status, 'uncertain');
  assert.equal(unresolved.handle, undefined);
});

test('T-41 unmanaged deployment-capable actions invalidate environment assurance', async t => {
  const f = await coding(await fixture(t));
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({
    defaultBranch: 'refs/heads/main',
    environments: {
      DEV: {
        target: 'dev-target',
        configDigest: digest('env-v1'),
        allowedStages: ['pre-production'],
      },
    },
    environmentMappings: [{
      provider: 'ci-provider',
      pipeline: 'application-delivery',
      label: 'pre-production',
      environment: 'DEV',
      target: 'dev-target',
      configDigest: digest('env-v1'),
    }],
    toolAdapters: [{
      toolName: 'fixture_deploy',
      match: { slot: 'dev' },
      action: {
        class: 'deploy',
        provider: 'ci-provider',
        pipeline: 'application-delivery',
        target: 'dev-target',
        configDigest: digest('env-v1'),
        stages: ['pre-production'],
        monitorCapability: true,
        artifactId: 'artifact-old',
      },
    }],
  }));
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('env-v1'),
    cause: 'environment before unmanaged redeployment',
  });
  await f.store.transaction(f.workItemId, tx => {
    const current = tx.get(cycle.id);
    current.artifacts.DEV = 'artifact-record-old';
    current.artifacts.STAGING = 'artifact-record-staging-old';
    current.deployments.DEV = 'deployment-old';
    current.deployments.STAGING = 'deployment-staging-old';
    current.results['T-dev'] = 'evidence-dev-old';
    current.results['T-staging'] = 'evidence-staging-old';
    tx.put(current);
    tx.put({
      type: 'artifact',
      id: 'artifact-record-old',
      workItemId: f.workItemId,
      sequence: 1,
      selectedAt: '2026-09-10T00:00:00.000Z',
      cycleId: cycle.id,
      artifactId: 'artifact-old',
      environment: 'DEV',
      sourceDigest: cycle.candidateDigest,
      configDigest: cycle.configDigest,
      buildRunId: 'build-old',
      name: 'package-old',
      artifactType: 'archive',
      evidenceRef: 'fixture:artifact-old',
      status: 'succeeded',
    });
    tx.put({
      type: 'operation',
      id: 'deployment-old',
      workItemId: f.workItemId,
      sessionId: f.sessionId,
      repositoryId: 'primary',
      bindingKey: 'fixture-binding',
      class: 'deploy',
      action: {
        class: 'deploy',
        repositoryId: 'primary',
        environment: 'DEV',
        target: 'dev-target',
        configDigest: cycle.configDigest,
        artifactId: 'artifact-old',
      },
      target: 'dev-target',
      status: 'succeeded',
      correlationKey: 'deployment-old',
      requestFingerprint: 'deployment-old-fingerprint',
      effectFingerprint: 'deployment-old-effect',
      intent: 'Historical successful DEV deployment',
      createdAt: '2026-09-10T00:00:00.000Z',
      dispatchBound: true,
      cycleId: cycle.id,
      candidateDigest: cycle.candidateDigest,
      candidateStamp: 'deployment-old-stamp',
      deploymentSequence: 1,
    });
    tx.put({
      type: 'test-evidence',
      id: 'evidence-dev-old',
      workItemId: f.workItemId,
      sequence: 1,
      cycleId: cycle.id,
      testId: 'T-dev',
      testSpecDigest: cycle.testSpecDigest,
      candidateDigest: cycle.candidateDigest,
      environment: 'DEV',
      implementation: 'docs/dev-flow.md',
      status: 'Passed',
      observedAt: '2026-09-10T00:00:00.000Z',
      activity: 'complete',
      evidenceRef: 'fixture:dev-old',
      artifactId: 'artifact-old',
      deploymentId: 'deployment-old',
      expectedMet: true,
      owner: 'agent',
      host: 'development-machine',
    });
  });

  await handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'fixture_deploy',
    toolArgs: { slot: 'dev' },
    toolResult: { textResultForLlm: '{"id":"unmanaged-deployment"}' },
  });
  const state = await f.store.load(f.workItemId);
  const invalidated = currentCycle(state.records, state.checkpoint);
  assert.equal(invalidated.artifacts.DEV, undefined);
  assert.equal(invalidated.artifacts.STAGING, undefined);
  assert.equal(invalidated.deployments.DEV, undefined);
  assert.equal(invalidated.deployments.STAGING, undefined);
  assert.equal(invalidated.results['T-dev'], undefined);
  assert.equal(invalidated.results['T-staging'], undefined);
  assert.equal(invalidated.step, 'environment-unmanaged-uncertain');
  assert.deepEqual(invalidated.invalidatedEnvironments, ['DEV', 'STAGING']);
  assert.equal(invalidated.environmentInvalidationSequences.DEV, 1);
  const oldDeploymentBytes = await fs.readFile(
    f.store.recordPath(f.workItemId, 'deployment-old'));
  await assert.rejects(recordOperation(f.store, {
    workItemId: f.workItemId,
    operationId: 'deployment-old',
    status: 'succeeded',
  }), { code: 'ID_CONFLICT' });
  assert.deepEqual(await fs.readFile(
    f.store.recordPath(f.workItemId, 'deployment-old')), oldDeploymentBytes);
  const reloaded = await f.store.load(f.workItemId);
  const recovered = currentCycle(reloaded.records, reloaded.checkpoint);
  assert.equal(recovered.artifacts.DEV, undefined);
  assert.equal(recovered.deployments.DEV, undefined);
  assert.ok(recovered.invalidatedEnvironments.includes('DEV'));
  assert.equal(stagePassed(recovered, reloaded.records, 'STAGING', f.clock), false);

  const deployRequest = {
    toolName: 'fixture_deploy',
    toolArgs: { slot: 'dev' },
    cwd: f.repo,
  };
  const deployFingerprint = fingerprint(deployRequest.toolName,
    deployRequest.toolArgs, await canonicalPath(f.repo));
  await f.store.transaction(f.workItemId, tx => {
    const current = tx.get(cycle.id);
    current.deployments.DEV = 'deployment-new';
    tx.put(current);
    tx.put({
      type: 'operation',
      id: 'deployment-new',
      workItemId: f.workItemId,
      sessionId: f.sessionId,
      repositoryId: 'primary',
      bindingKey: 'fixture-binding',
      class: 'deploy',
      action: {
        class: 'deploy',
        repositoryId: 'primary',
        environment: 'DEV',
        target: 'dev-target',
        configDigest: cycle.configDigest,
        artifactId: 'artifact-old',
      },
      target: 'dev-target',
      status: 'dispatching',
      correlationKey: 'deployment-new',
      requestFingerprint: deployFingerprint,
      effectFingerprint: 'deployment-new-effect',
      intent: 'Managed replacement DEV deployment',
      createdAt: '2026-09-10T00:01:00.000Z',
      dispatchBound: true,
      environmentBoundaryApplied: true,
      cycleId: cycle.id,
      candidateDigest: cycle.candidateDigest,
      candidateStamp: 'deployment-new-stamp',
      deploymentSequence: 2,
    });
  });
  await handleHook(f.store, 'postToolUse', {
    ...deployRequest,
    sessionId: f.sessionId,
    toolResult: { textResultForLlm: '{"id":"deployment-new-run"}' },
  });
  let managed = (await f.store.records(f.workItemId))
    .find(record => record.id === 'deployment-new');
  assert.equal(managed.status, 'uncertain');
  await recordOperation(f.store, {
    workItemId: f.workItemId,
    operationId: managed.id,
    status: 'succeeded',
    handle: 'deployment-new-run',
    target: managed.target,
    requestFingerprint: managed.requestFingerprint,
    evidenceRef: 'fixture:reconciled-new-deployment',
  }, { reconcile: true });
  const reconciled = await f.store.load(f.workItemId);
  const reconciledCycle = currentCycle(reconciled.records, reconciled.checkpoint);
  assert.equal(reconciled.records.find(record =>
    record.id === 'deployment-new').status, 'uncertain');
  assert.equal(reconciled.records.find(record =>
    record.id === 'deployment-new').resultGap, 'current-result-observation-required');
  assert.equal(reconciledCycle.deployments.DEV, undefined);
  assert.ok(reconciledCycle.invalidatedEnvironments.includes('DEV'));
  assert.ok(reconciledCycle.invalidatedEnvironments.includes('STAGING'));
  await handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'bash',
    toolArgs: { command: 'az webapp deploy --name dev-app' },
    toolResult: { textResultForLlm: '{"status":"completed"}' },
  });
  const unknownDeployment = await f.store.load(f.workItemId);
  const unknownCycle = currentCycle(unknownDeployment.records,
    unknownDeployment.checkpoint);
  assert.deepEqual(unknownCycle.invalidatedEnvironments, ['DEV', 'STAGING']);
  assert.equal(unknownCycle.deployments.DEV, undefined);
  assert.equal(nextDeploymentSequence({
    ...reconciledCycle,
    lastDeploymentSequence: 7,
    environmentInvalidationSequences: { DEV: 7 },
  }, []), 8);
});

test('T-41 post-hook shell normalization failures still invalidate environments', async t => {
  const f = await coding(await fixture(t));
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('shell-normalization-v1'),
    cause: 'candidate before invalid shell callback',
  });
  await f.store.transaction(f.workItemId, tx => {
    const current = tx.get(cycle.id);
    current.deployments.DEV = 'previous-dev';
    current.results['T-dev'] = 'previous-dev-evidence';
    tx.put(current);
  });
  await assert.rejects(handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: '\\/server/share/repository',
    toolName: 'cmd',
    toolArgs: { command: 'az webapp deploy --name dev-app' },
    toolResult: { textResultForLlm: '{"status":"completed"}' },
  }), { code: 'HOOK' });
  const state = await f.store.load(f.workItemId);
  const invalidated = currentCycle(state.records, state.checkpoint);
  assert.equal(state.assurancePending, true);
  assert.deepEqual(invalidated.invalidatedEnvironments, ['DEV', 'STAGING']);
  assert.equal(invalidated.deployments.DEV, undefined);
});

test('T-42 direct framework maintenance is trusted outside Git across shell adapters', async t => {
  const f = await fixture(t, { initialize: false });
  const outside = await fs.realpath(await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdlc-maintenance-workspace-')));
  t.after(async () => fs.rm(outside, { recursive: true, force: true }));
  const home = path.join(outside, 'copilot home with spaces');
  for (const toolName of ['bash', 'powershell', 'cmd']) {
    for (const command of ['doctor', 'install', 'update', 'uninstall']) {
      const source = command === 'update' ? ` --source-root "${path.resolve('.')}"` : '';
      const request = {
        cwd: outside,
        sessionId: `maintenance-${toolName}`,
        toolName,
        toolArgs: {
          command: `node "${entry}" ${command} --home "${home}"${source}`,
        },
      };
      assert.equal((await evaluateGate(f.store, request)).permissionDecision, undefined,
        `${toolName}: ${command}`);
      assert.equal((await gate(f.store, request)).permissionDecision, undefined,
        `${toolName}: ${command}`);
    }
  }
});

test('T-42 receipt-selected framework source is trusted; variants stay advisory', async t => {
  const f = await fixture(t, { initialize: false });
  const outside = await fs.realpath(await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdlc-selected-source-')));
  t.after(async () => fs.rm(outside, { recursive: true, force: true }));
  const selected = path.join(outside, 'selected framework');
  await fs.mkdir(path.join(selected, 'bin'), { recursive: true });
  await fs.writeFile(path.join(selected, 'bin', 'sdlc.mjs'), '// selected entry\n');
  await fs.writeFile(path.join(selected, 'package.json'),
    `${JSON.stringify({ name: 'ai-sdlc-framework', version: '9.9.9' })}\n`);
  const command = `node "${path.join(selected, 'bin', 'sdlc.mjs')}" update ` +
    `--home "${path.join(outside, 'copilot home')}" --source-root "${selected}"`;
  const request = { cwd: outside, sessionId: f.sessionId, toolName: 'powershell',
    toolArgs: { command } };
  const installedEntryRequest = {
    ...request,
    toolArgs: {
      command: `node "${entry}" update --home "${path.join(outside, 'copilot home')}" ` +
        `--source-root "${selected}"`,
    },
  };
  await captureUserInput(f.store, { sessionId: f.sessionId,
    source: 'userPromptSubmitted', input: 'Unrelated user request.' });
  assert.equal((await evaluateGate(f.store, request)).permissionDecision, 'deny');
  assert.equal((await evaluateGate(f.store, installedEntryRequest)).permissionDecision, 'deny');
  assert.equal((await gate(f.store, installedEntryRequest)).unmanaged, true);
  await handleHook(f.store, 'postToolUseFailure', {
    ...installedEntryRequest,
    toolResult: { textResultForLlm: 'Owned classification probe was not dispatched' },
  });
  const input = `Use the framework checkout at ${selected} to update.`;
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId,
    source: 'userPromptSubmitted', input });
  await selectMaintenanceSource(f.store, {
    sessionId: f.sessionId,
    receiptId: receipt.id,
    input,
    sourceRoot: selected,
  });
  assert.equal((await evaluateGate(f.store, request)).permissionDecision, undefined);
  assert.equal((await evaluateGate(f.store, installedEntryRequest)).permissionDecision, undefined);

  for (const malicious of [
    `node "${path.join(selected, 'bin', 'other.mjs')}" update --home "${outside}"`,
    `${command}; Remove-Item victim`,
    `${command} > result.txt`,
    `node arbitrary.mjs update --home "${outside}"`,
  ]) {
    const candidate = { ...request, toolArgs: { command: malicious } };
    assert.equal((await evaluateGate(f.store, candidate)).permissionDecision, 'deny',
      malicious);
    const strict = await gate(f.store, candidate);
    assert.equal(strict.permissionDecision, undefined);
    assert.equal(strict.advisory, undefined);
    assert.equal(strict.unmanaged, true);
  }
});

async function publicReleaseSourceRoot(root) {
  const provenance = JSON.parse(await fs.readFile(
    new URL('./fixtures/upgrade-v0.3.1-source.json', import.meta.url), 'utf8'));
  assert.equal(provenance.source.commit, '8b2e4e8719b407454e28f84d716907b0ff834d3c');
  assert.equal(provenance.version, '0.3.1');
  const archive = await fs.readFile(new URL('./fixtures/upgrade-v0.3.1-source.tar.gz', import.meta.url));
  assert.equal(archive.length, provenance.archive.bytes);
  assert.equal(digest(archive), '598c42d038b53cb0b3573f993b31e518daa839952f1f01e747387a4fae4a4a62');
  const entries = readTarGzip(archive);
  assert.equal(entries.length, provenance.files.length);
  const source = path.join(root, 'public 0.3.1 source');
  for (const entry of entries) {
    const original = provenance.files.find(file => file.path === entry.path);
    assert.ok(original);
    assert.equal(digest(entry.data), original.sha256);
    assert.equal(entry.mode, original.mode);
    const file = path.join(source, ...entry.path.split('/'));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, entry.data, { flag: 'wx', mode: entry.mode });
  }
  const pkg = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'ai-sdlc-framework');
  assert.equal(pkg.version, provenance.version);
  assert.equal(pkg.license, 'MIT');
  return source;
}

test('T-42 authentic public installation upgrades through the new package while preserving owned content', async t => {
  const intact = await fixture(t, { initialize: false });
  const old = await publicReleaseSourceRoot(intact.root);
  const installOld = async f => {
    // Let the released CLI create its own runtime, not the current fixture's defaults.
    await fs.rm(f.home, { recursive: true });
    const result = await runEntry(process.execPath, [
      path.join(old, 'bin', 'sdlc.mjs'), 'install', '--home', f.home, '--source-root', old,
    ], '');
    assert.equal(result.code, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).installed, true);
  };
  await installOld(intact);
  const runtime = path.join(intact.home, 'sdlc', 'runtime', 'retained.json');
  await fs.mkdir(path.dirname(runtime), { recursive: true });
  await fs.writeFile(runtime, '{"retained":true}\n');
  await fs.writeFile(path.join(intact.home, 'unowned.txt'), 'keep\n');
  assert.equal((await doctor(intact.store)).frameworkVersion, '0.3.1');
  const installedEntry = path.join(intact.home, 'sdlc', 'bin', 'sdlc.mjs');
  const previous = await runEntry(process.execPath, [
    installedEntry, 'doctor', '--home', intact.home,
  ], '');
  assert.equal(previous.code, 0, previous.stderr);
  assert.equal(JSON.parse(previous.stdout).frameworkVersion, '0.3.1');
  const updated = await runEntry(process.execPath, [
    entry,
    'update',
    '--home',
    intact.home,
    '--source-root',
    path.resolve('.'),
  ], '');
  assert.equal(updated.code, 0, updated.stderr);
  assert.equal(JSON.parse(updated.stdout).installed, true);
  const current = await doctor(intact.store);
  assert.equal(current.installed, true);
  assert.equal(current.frameworkVersion, packageVersion);
  assert.deepEqual(current.findings, []);
  assert.equal(await fs.readFile(runtime, 'utf8'), '{"retained":true}\n');
  assert.equal(await fs.readFile(path.join(intact.home, 'unowned.txt'), 'utf8'), 'keep\n');
  const repeated = await runEntry(process.execPath, [
    installedEntry, 'update', '--home', intact.home, '--source-root', path.resolve('.'),
  ], '');
  assert.equal(repeated.code, 0, repeated.stderr);
  assert.equal(JSON.parse(repeated.stdout).installed, true);
  assert.deepEqual(JSON.parse(repeated.stdout).changedFiles, []);
  assert.deepEqual((await doctor(intact.store)).findings, []);
  assert.equal(await fs.readFile(runtime, 'utf8'), '{"retained":true}\n');
  assert.equal(await fs.readFile(path.join(intact.home, 'unowned.txt'), 'utf8'), 'keep\n');

  const conflicted = await fixture(t, { initialize: false });
  await installOld(conflicted);
  const owned = path.join(conflicted.home, 'skills', 'sdlc', 'SKILL.md');
  await fs.appendFile(owned, '\nUser-owned modification.\n');
  const before = await fs.readFile(owned, 'utf8');
  await assert.rejects(install(conflicted.store), { code: 'INSTALL_CONFLICT' });
  assert.equal(await fs.readFile(owned, 'utf8'), before);
  const report = await doctor(conflicted.store);
  assert.equal(report.frameworkVersion, '0.3.1');
  assert.ok(report.findings.some(finding => finding.includes('skills/sdlc/SKILL.md')));
});

// These labels describe controlled manifest fixtures, not historical release binaries.
for (const version of ['0.1.0', '0.3.0', '1.2.0', '1.2.1', '1.3.0', 'legacy-build']) {
  test(`T-42 recognized manifest format upgrades independently of version label ${version}`, async t => {
    const f = await fixture(t, { initialize: false });
    await install(f.store);
    const manifestFile = path.join(f.home, 'sdlc', 'install-manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
    const ownedPath = 'skills/sdlc/SKILL.md';
    const owned = path.join(f.home, ...ownedPath.split('/'));
    const earlier = Buffer.from(`Controlled earlier owned skill for ${version}.\n`);
    const obsoletePath = 'sdlc/obsolete-owned-fixture.txt';
    const obsolete = path.join(f.home, ...obsoletePath.split('/'));
    await fs.writeFile(owned, earlier);
    await fs.writeFile(obsolete, 'obsolete owned fixture\n');
    manifest.version = version;
    manifest.files[ownedPath] = digest(earlier);
    manifest.files[obsoletePath] = digest(Buffer.from('obsolete owned fixture\n'));
    await fs.writeFile(manifestFile, `${JSON.stringify(manifest)}\n`);
    const runtime = path.join(f.home, 'sdlc', 'runtime', 'retained-version-fixture.json');
    const unowned = path.join(f.home, 'unowned.txt');
    await fs.writeFile(runtime, '{"retained":true}\n');
    await fs.writeFile(unowned, 'unrelated user content\n');
    assert.equal((await doctor(f.store)).frameworkVersion, version);
    assert.equal((await install(f.store)).installed, true);
    const current = await doctor(f.store);
    assert.equal(current.frameworkVersion, packageVersion);
    assert.deepEqual(current.findings, []);
    await assert.rejects(fs.stat(obsolete), { code: 'ENOENT' });
    assert.equal(await fs.readFile(runtime, 'utf8'), '{"retained":true}\n');
    assert.equal(await fs.readFile(unowned, 'utf8'), 'unrelated user content\n');

    const conflicted = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
    conflicted.version = version;
    await fs.writeFile(manifestFile, `${JSON.stringify(conflicted)}\n`);
    await fs.appendFile(owned, '\nUser-owned modification.\n');
    const before = await fs.readFile(owned);
    const previousManifest = await fs.readFile(manifestFile);
    await assert.rejects(install(f.store), { code: 'INSTALL_CONFLICT' });
    assert.deepEqual(await fs.readFile(owned), before);
    assert.deepEqual(await fs.readFile(manifestFile), previousManifest);
    assert.equal((await doctor(f.store)).frameworkVersion, version);
    assert.equal(await fs.readFile(runtime, 'utf8'), '{"retained":true}\n');
    assert.equal(await fs.readFile(unowned, 'utf8'), 'unrelated user content\n');
  });
}

test('T-42 unknown ownership manifests refuse upgrades without mutating installed content or state', async t => {
  for (const previous of [
    { owner: 'another-owner', schemaVersion: 1 },
    { owner: 'ai-sdlc-framework', schemaVersion: 0 },
    { owner: 'ai-sdlc-framework', schemaVersion: 2 },
  ]) {
    const f = await fixture(t, { initialize: false });
    await install(f.store);
    const manifestFile = path.join(f.home, 'sdlc', 'install-manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
    Object.assign(manifest, previous);
    await fs.writeFile(manifestFile, `${JSON.stringify(manifest)}\n`);
    const runtime = path.join(f.home, 'sdlc', 'runtime', 'retained-format-fixture.json');
    const unowned = path.join(f.home, 'unowned.txt');
    await fs.writeFile(runtime, '{"retained":true}\n');
    await fs.writeFile(unowned, 'unrelated user content\n');
    const paths = [...Object.keys(manifest.files), 'sdlc/install-manifest.json',
      'copilot-instructions.md', 'sdlc/runtime/retained-format-fixture.json', 'unowned.txt'];
    const before = await Promise.all(paths.map(async relative =>
      [relative, await fs.readFile(path.join(f.home, ...relative.split('/')))]));
    await assert.rejects(install(f.store), { code: 'INSTALL_CONFLICT' });
    for (const [relative, bytes] of before) {
      assert.deepEqual(await fs.readFile(path.join(f.home, ...relative.split('/'))), bytes, relative);
    }
  }
});

test('T-42 README documents cross-platform npm migration and complete maintenance procedures', async () => {
  const readme = await fs.readFile('README.md', 'utf8');
  assert.ok(markdownLinks(readme).links.includes('docs/installation/README.md'),
    'README must link to the installation guide regardless of link wording');
  const installation = await fs.readFile('docs/installation/copilot-cli.md', 'utf8');
  const platforms = ['Windows', 'macOS', 'Linux'];
  const heading = text => installation.indexOf(`\n${text}\n`);
  const next = installation.indexOf('\n## ', heading('## Linux') + 1);
  const chapters = platforms.map((platform, index) => {
    const start = heading(`## ${platform}`);
    const end = index + 1 < platforms.length ? heading(`## ${platforms[index + 1]}`) : next;
    assert.ok(start >= 0 && end > start, platform);
    return installation.slice(start, end);
  });
  const commands = section => [...section.matchAll(
    /^ *```(?:sh|powershell|bat)\r?\n([\s\S]*?)^ *```/gmu)]
    .map(match => match[1]).join('\n');
  // Every system has the same five steps, and every step shows a complete command.
  const steps = [
    ['Install on', /^ *npx ai-sdlc-framework@latest install$/mu],
    ['Check the installation on', /^ *npx ai-sdlc-framework@latest doctor$/mu],
    ['Update on', /^ *npx ai-sdlc-framework@latest install$/mu],
    ['Uninstall on', /^ *npx ai-sdlc-framework@latest uninstall$/mu],
    ['Start over on', /^ *npx ai-sdlc-framework@latest install --purge-existing$/mu],
  ];
  for (const [index, platform] of platforms.entries()) {
    const chapter = chapters[index];
    const headings = [...chapter.matchAll(/^### (.+)$/gmu)].map(match => match[1]);
    assert.deepEqual(headings, steps.map(([step]) => `${step} ${platform}`), platform);
    for (const [step, command] of steps) {
      const start = chapter.indexOf(`### ${step} ${platform}\n`);
      const end = chapter.indexOf('\n### ', start + 1);
      const section = chapter.slice(start, end < 0 ? undefined : end);
      assert.match(commands(section), command, `${step} ${platform}`);
      if (!step.startsWith('Start over')) {
        assert.doesNotMatch(commands(section), /--purge/u, `${step} ${platform} must keep the user's records`);
      }
    }
    const uninstall = chapter.slice(chapter.indexOf('### Uninstall on'), chapter.indexOf('### Start over on'));
    assert.match(uninstall, /keeps your records in the `runtime` folder/u, `${platform}: name what an uninstall keeps`);
    const startOver = chapter.slice(chapter.indexOf('### Start over on'));
    assert.match(startOver, /cannot be undone/iu, platform);
    assert.match(startOver, /Close Copilot/iu, platform);
  }
  for (const section of ['Use another home folder', 'Install a fixed version', 'Install offline', 'Install without npm']) {
    assert.ok(heading(`## ${section}`) >= 0, section);
  }
  assert.match(installation, /--home/u);
});
