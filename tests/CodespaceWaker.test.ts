import { describe, expect, it } from 'vitest';
import { classifyCodespaceState } from '@/src/services/CodespaceWaker';

describe('classifyCodespaceState', () => {
  it.each([
    ['ShuttingDown', 'shuttingDown'],
    ['Shutdown', 'needsStart'],
    ['Starting', 'starting'],
    ['Queued', 'starting'],
    ['Provisioning', 'starting'],
    ['Created', 'starting'],
    ['Awaiting', 'starting'],
    ['Updating', 'starting'],
    ['Rebuilding', 'starting'],
    ['Available', 'available'],
    ['Unknown', 'terminal'],
    ['Unavailable', 'terminal'],
    ['Deleted', 'terminal'],
    ['Moved', 'terminal'],
    ['Archived', 'terminal'],
    ['Failed', 'terminal'],
    ['Exporting', 'terminal'],
  ])('classifies the GitHub Codespace state %s as %s', (state, expected) => {
    expect(classifyCodespaceState(state)).toBe(expected);
  });

  it.each(['', 'Hibernating'])('classifies the unknown state "%s" as terminal', (state) => {
    expect(classifyCodespaceState(state)).toBe('terminal');
  });
});
