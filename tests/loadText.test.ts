import { describe, expect, it } from 'vitest';
import en from '@/src/locales/en.json';
import { loadErrorText, loadStageTextKey } from '@/src/utils/loadText';
import type { LoadFailure, LoadStage } from '@/src/services/AudioDeviceFetchService';

describe('loadErrorText', () => {
  it.each<{ failure: LoadFailure; key: string; params?: Record<string, string | number> }>([
    { failure: { reason: 'codespaceRoute', status: 404, code: 'CODESPACE_NOT_FOUND', message: 'm' }, key: 'loadErrorCodespaceNotFound' },
    { failure: { reason: 'codespaceRoute', status: 500, code: 'INTERNAL_ERROR', message: 'm' }, key: 'loadErrorNotConfigured' },
    { failure: { reason: 'codespaceRoute', status: 502, code: 'GITHUB_REQUEST_FAILED', message: 'm' }, key: 'loadErrorGithub' },
    { failure: { reason: 'codespaceRoute', status: 502, code: 'UPSTREAM_UNREACHABLE', message: 'm' }, key: 'loadErrorStartServiceUnreachable' },
    { failure: { reason: 'codespaceRoute', status: 504, message: 'Gateway Timeout' }, key: 'loadErrorStartServiceUnreachable' },
    { failure: { reason: 'codespaceRoute', message: 'Failed to fetch' }, key: 'loadErrorNoConnection' },
    { failure: { reason: 'terminalState', state: 'Failed' }, key: 'loadErrorUnusableState', params: { state: 'Failed' } },
    { failure: { reason: 'timeout' }, key: 'loadErrorTimeout' },
    { failure: { reason: 'backend', status: 500, message: 'm' }, key: 'loadErrorBackend', params: { status: 500 } },
    { failure: { reason: 'backend', message: 'Failed to fetch' }, key: 'loadErrorNoConnection' },
    { failure: { reason: 'backendUnreachable' }, key: 'loadErrorBackendUnreachable' },
  ])('maps $failure.reason $failure.status $failure.code to $key', ({ failure, key, params }) => {
    const text = loadErrorText(failure);

    expect(text).toEqual(params ? { key, params } : { key });
    expect(en).toHaveProperty(key);
  });
});

describe('loadStageTextKey', () => {
  it.each<[LoadStage, string]>([
    ['loading', 'loadStageLoading'],
    ['shuttingDown', 'loadStageShuttingDown'],
    ['starting', 'loadStageStarting'],
    ['backendStarting', 'loadStageBackendStarting'],
  ])('maps the stage %s to %s', (stage, key) => {
    expect(loadStageTextKey(stage)).toBe(key);
    expect(en).toHaveProperty(key);
  });
});
