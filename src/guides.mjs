import path from 'node:path';
import { isAutonomousDocReviewActive } from './doc-review.mjs';

// A folder holds the guides of one job: `common.md` for every session, and `manual.md` or `unattended.md` for one mode.
const START = { manual: ['starting/common.md', 'starting/manual.md'], unattended: ['starting/common.md', 'starting/unattended.md'] };
const STAGES = {
  manual: {
    requirements: ['knowledge-retrieval/common.md'],
    'test-design': ['testing/common.md'],
    'technical-design': ['building/common.md'],
    coding: ['coding/common.md', 'coding/manual.md', 'testing/common.md', 'testing/manual.md', 'building/common.md',
      'reviewing/common.md', 'reviewing/manual.md'],
    publishing: ['publishing/common.md', 'publishing/manual.md'],
  },
  unattended: {
    requirements: ['knowledge-retrieval/common.md', 'reviewing/unattended.md'],
    'test-design': ['testing/common.md', 'reviewing/unattended.md'],
    'technical-design': ['building/common.md', 'reviewing/unattended.md'],
    coding: ['coding/common.md', 'coding/unattended.md', 'testing/common.md', 'testing/unattended.md', 'building/common.md',
      'reviewing/common.md', 'reviewing/unattended.md'],
    publishing: ['testing/unattended.md', 'publishing/common.md', 'publishing/unattended.md'],
  },
};

const mode = session => isAutonomousDocReviewActive(session) ? 'unattended' : 'manual';
export const guideFiles = (session, stage) => STAGES[mode(session)][stage] ?? [];
export const startGuideFiles = session => START[mode(session)];

export const startGuides = (store, session) =>
  startGuideFiles(session).map(file => path.join(store.home, 'sdlc', 'instructions', ...file.split('/'))).join(' and ');

// The always-loaded instructions say where this folder is. Its path could be too long for the summary of `resume`.
const named = files => files.length ? `Read in sdlc/instructions when the job begins: ${files.join(', ')}` : null;
/** One line that names the guides of a stage, for the mode of this session. */
export const stageGuides = (session, stage) => named(guideFiles(session, stage));
export const resumeGuides = (session, stage) => named([...startGuideFiles(session), ...guideFiles(session, stage)]);
