import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyCodespaceState, ProbeResult, wakeCodespace, WakeProgress } from '@/src/services/CodespaceWaker';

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

const STATUS_URL = '/api/codespaces/status';
const START_URL = '/api/codespaces/start';
const MINUTE = 60_000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

// A Codespace state, or a status route response; the last entry repeats.
type StatusStep = string | (() => Response);

function stubRoutes(statusSteps: StatusStep[], startResponse: () => Response = () => jsonResponse({ ok: true, state: 'Starting' })) {
  const steps = [...statusSteps];
  const fetchMock = vi.fn(async (url: string) => {
    if (url === STATUS_URL) {
      const step = steps.length > 1 ? steps.shift()! : steps[0];
      return typeof step === 'string' ? jsonResponse({ state: step }) : step();
    }
    if (url === START_URL) return startResponse();
    throw new Error(`Unexpected URL ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    urls: () => fetchMock.mock.calls.map(([url]) => url),
    count: (url: string) => fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url).length,
  };
}

function probeReturning(...results: ProbeResult<string>[]) {
  const probe = vi.fn<(signal: AbortSignal) => Promise<ProbeResult<string>>>();
  results.forEach(result => probe.mockResolvedValueOnce(result));
  return probe.mockResolvedValue(results[results.length - 1]);
}

const ready: ProbeResult<string> = { kind: 'ok', value: 'devices' };
const notReady: ProbeResult<string> = { kind: 'notReady' };

async function runWake(probe: ReturnType<typeof probeReturning>) {
  const startedAt = Date.now();
  // Elapsed time at each progress report, to check when `slow` starts.
  const elapsed: number[] = [];
  const onProgress = vi.fn<(progress: WakeProgress) => void>(() => { elapsed.push(Date.now() - startedAt); });
  const resultPromise = wakeCodespace(probe, onProgress, new AbortController().signal);
  await vi.runAllTimersAsync();
  return { result: await resultPromise, onProgress, elapsed };
}

function firstSlowElapsed(onProgress: { mock: { calls: [WakeProgress][] } }, elapsed: number[]): number {
  return elapsed[onProgress.mock.calls.findIndex(([progress]) => progress.slow)];
}

describe('wakeCodespace', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends start once when the state is Shutdown and returns the probe value when the backend answers', async () => {
    const routes = stubRoutes(['Shutdown', 'Starting', 'Available']);

    const { result } = await runWake(probeReturning(notReady, ready));

    expect(result).toEqual({ kind: 'ok', value: 'devices' });
    expect(routes.count(START_URL)).toBe(1);
  });

  it('never sends start while ShuttingDown and sends it once after Shutdown', async () => {
    const routes = stubRoutes(['ShuttingDown', 'ShuttingDown', 'ShuttingDown', 'Shutdown', 'Shutdown', 'Available']);

    await runWake(probeReturning(ready));

    expect(routes.urls().slice(0, 5)).toEqual([STATUS_URL, STATUS_URL, STATUS_URL, STATUS_URL, START_URL]);
    expect(routes.count(START_URL)).toBe(1);
  });

  it.each(['Starting', 'Available'])('does not send start when the state is %s', async (state) => {
    const routes = stubRoutes([state, 'Available']);

    await runWake(probeReturning(ready));

    expect(routes.count(START_URL)).toBe(0);
  });

  it('keeps probing while Available until the backend answers', async () => {
    stubRoutes(['Available']);
    const probe = probeReturning(notReady, notReady, ready);

    const { result } = await runWake(probe);

    expect(result).toEqual({ kind: 'ok', value: 'devices' });
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it('reports the stages shuttingDown, starting and backendStarting with a constant startedAt', async () => {
    stubRoutes(['ShuttingDown', 'Shutdown', 'Starting', 'Available']);
    const startedAt = Date.now();

    const { onProgress } = await runWake(probeReturning(ready));

    const progress = onProgress.mock.calls.map(([p]) => p);
    expect(progress.map(p => p.stage)).toEqual(['shuttingDown', 'starting', 'starting', 'backendStarting']);
    expect(new Set(progress.map(p => p.startedAt))).toEqual(new Set([startedAt]));
  });

  it.each([
    { status: 404, code: 'CODESPACE_NOT_FOUND' },
    { status: 500, code: 'INTERNAL_ERROR' },
  ])('fails at once on status error $status $code', async ({ status, code }) => {
    const routes = stubRoutes([() => jsonResponse({ error: 'msg', code }, status)]);

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'codespaceRoute', status, code, message: 'msg' } });
    expect(routes.count(STATUS_URL)).toBe(1);
  });

  it('fails at once when the status route gets no response', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'codespaceRoute', message: 'Failed to fetch' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('continues after two consecutive 502 status errors', async () => {
    const badGateway = () => jsonResponse({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' }, 502);
    stubRoutes([badGateway, badGateway, 'Available']);

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({ kind: 'ok', value: 'devices' });
  });

  it('fails on the third consecutive 502 status error', async () => {
    const badGateway = () => jsonResponse({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' }, 502);
    const routes = stubRoutes([badGateway, badGateway, 'ShuttingDown', badGateway, badGateway, badGateway]);

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({
      kind: 'failed',
      failure: { reason: 'codespaceRoute', status: 502, code: 'UPSTREAM_UNREACHABLE', message: 'fetch failed' },
    });
    expect(routes.count(STATUS_URL)).toBe(6);
  });

  it('fails at once when the start request fails', async () => {
    stubRoutes(['Shutdown'], () => jsonResponse({ error: 'GitHub Codespaces request failed with 409.', code: 'GITHUB_REQUEST_FAILED' }, 502));

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({
      kind: 'failed',
      failure: {
        reason: 'codespaceRoute',
        status: 502,
        code: 'GITHUB_REQUEST_FAILED',
        message: 'GitHub Codespaces request failed with 409.',
      },
    });
  });

  it('fails at once on a terminal state', async () => {
    const routes = stubRoutes(['Failed']);

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'terminalState', state: 'Failed' } });
    expect(routes.count(STATUS_URL)).toBe(1);
  });

  it('fails at once when the backend answers with an error', async () => {
    stubRoutes(['Available']);
    const probe = probeReturning({ kind: 'failed', status: 500, message: 'Failed to fetch devices: 500' });

    const { result } = await runWake(probe);

    expect(result).toEqual({
      kind: 'failed',
      failure: { reason: 'backend', status: 500, message: 'Failed to fetch devices: 500' },
    });
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('times out 3 min after the start phase began when the backend does not answer', async () => {
    stubRoutes(['ShuttingDown', 'Shutdown', 'Available']);
    const startedAt = Date.now();

    const { result } = await runWake(probeReturning(notReady));

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'timeout' } });
    // One poll of ShuttingDown before the start phase, then 3 min.
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(3 * MINUTE);
    expect(Date.now() - startedAt).toBeLessThan(3.5 * MINUTE);
  });

  it('times out after 22 min in total', async () => {
    stubRoutes(['ShuttingDown']);
    const startedAt = Date.now();

    const { result } = await runWake(probeReturning(ready));

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'timeout' } });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(22 * MINUTE);
    expect(Date.now() - startedAt).toBeLessThan(22.5 * MINUTE);
  });

  it('marks the progress slow from 15 min of shutting down on', async () => {
    stubRoutes(['ShuttingDown']);

    const { onProgress, elapsed } = await runWake(probeReturning(ready));

    const slowFrom = firstSlowElapsed(onProgress, elapsed);
    expect(slowFrom).toBeGreaterThanOrEqual(15 * MINUTE);
    expect(slowFrom).toBeLessThan(15 * MINUTE + 10_000);
  });

  it('marks the progress slow from 2 min of starting on', async () => {
    stubRoutes(['ShuttingDown', 'Starting']);

    const { onProgress, elapsed } = await runWake(probeReturning(ready));

    // The start phase begins with the second poll, one poll interval after the first.
    const slowFrom = firstSlowElapsed(onProgress, elapsed) - elapsed[1];
    expect(slowFrom).toBeGreaterThanOrEqual(2 * MINUTE);
    expect(slowFrom).toBeLessThan(2 * MINUTE + 10_000);
  });

  it('stops polling and sends no start after abort', async () => {
    const routes = stubRoutes(['ShuttingDown', 'Shutdown']);
    const controller = new AbortController();
    const onProgress = vi.fn(() => controller.abort());

    const resultPromise = wakeCodespace(probeReturning(ready), onProgress, controller.signal);
    await vi.runAllTimersAsync();

    await expect(resultPromise).resolves.toEqual({ kind: 'aborted' });
    expect(routes.urls()).toEqual([STATUS_URL]);
  });
});
