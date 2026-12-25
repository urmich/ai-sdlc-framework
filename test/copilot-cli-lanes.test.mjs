export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["scripts/workflow-policy.mjs"]}],
  "applicability": [{
    "names": ["T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression: the independent Copilot CLI project needs its own lanes, because the shared lanes have no Copilot CLI.",
    "prerequisites": ["Node >=22"]
  }],
  "projects": [{
    "root": "test/copilot-cli",
    "files": ["test/copilot-cli/session.test.mjs"],
    "coverage": "fixture-only",
    "owner": "auto-doc-review",
    "reason": "Runs the packaged framework inside the real Copilot CLI with a scripted model. Needs an integrity-pinned download, so it runs in the Copilot CLI workflow and not in the shared lanes.",
    "command": ["node", "--test", "session.test.mjs"],
    "prerequisites": ["npm registry access for the locked Copilot CLI packages", "Git"]
  }],
  "groups": [{
    "root": "T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};
import test from 'node:test';
import { assertLanes } from './cli-sessions/lanes.mjs';

test('T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials', () =>
  assertLanes({ job: 'copilot-cli', packageName: '@github/copilot' }));
