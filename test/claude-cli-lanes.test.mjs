export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["scripts/workflow-policy.mjs"]}],
  "applicability": [{
    "names": ["T-248 the Claude Code sessions run on all four lanes with a pinned version and no credentials"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "claude-code-support",
    "reason": "PR-only regression: the independent Claude Code project needs its own lanes, because the shared lanes have no Claude Code.",
    "prerequisites": ["Node >=22"]
  }],
  "projects": [{
    "root": "test/claude-cli",
    "files": ["test/claude-cli/session.test.mjs"],
    "coverage": "fixture-only",
    "owner": "claude-code-support",
    "reason": "Runs the packaged framework inside the real Claude Code with a scripted model. Needs an integrity-pinned download, so it runs in the Claude Code workflow and not in the shared lanes.",
    "command": ["node", "--test", "session.test.mjs"],
    "prerequisites": ["npm registry access for the locked Claude Code packages", "Git"]
  }],
  "groups": [{
    "root": "T-248 the Claude Code sessions run on all four lanes with a pinned version and no credentials",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAUDE_TESTED_VERSION } from '../src/host-claude.mjs';
import { assertLanes } from './cli-sessions/lanes.mjs';

test('T-248 the Claude Code sessions run on all four lanes with a pinned version and no credentials', async () => {
  assert.equal(await assertLanes({ job: 'claude-cli', packageName: '@anthropic-ai/claude-code' }), CLAUDE_TESTED_VERSION);
});
