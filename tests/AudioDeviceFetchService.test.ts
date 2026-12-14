import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AudioDeviceFetchService,
  fetchDevicesOnce,
  loadDevices,
  LoadProgress,
} from '@/src/services/AudioDeviceFetchService';
import { startCodespace } from '@/src/services/startCodespace';
import { AudioDevice } from '@/src/types/AudioDevice';
import { ApiAudioDevice } from '@/src/types/ApiAudioDevice';
import { DeviceFlowType } from '@/src/types/DeviceFlowType';
import { DeviceMessageType } from '@/src/types/DeviceMessageType';

vi.mock('@/src/services/startCodespace', () => ({
  startCodespace: vi.fn(),
}));

describe('AudioDeviceFetchService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('requests the Codespace start only once per retry sequence', async () => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_API_HOSTED_ON', 'GITHUB');
    vi.stubEnv('NEXT_PUBLIC_API_GITHUB_URL', 'https://example-5027.app.github.dev/api');
    vi.mocked(startCodespace).mockResolvedValue({ ok: true, status: 202 });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const onProgress = vi.fn();
    const service = new AudioDeviceFetchService(onProgress, key => key);

    const devicesPromise = service.fetchAudioDevices();
    await vi.runAllTimersAsync();

    await expect(devicesPromise).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(startCodespace).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenLastCalledWith({ progress: 100, error: null });
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const apiDevice: ApiAudioDevice = {
  pnpId: 'pnp-1',
  name: 'Microphone',
  renderVolume: 0,
  captureVolume: 50,
  updateDate: '2026-12-14T10:00:00Z',
  hostName: 'host-1',
  operationSystemName: 'Windows 11',
  flowType: DeviceFlowType.Capture,
  deviceMessageType: DeviceMessageType.Confirmed,
};

describe('fetchDevicesOnce', () => {
  let signal: AbortSignal;

  beforeEach(() => {
    signal = new AbortController().signal;
  });

  it('returns the devices on 200 with an array', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([apiDevice])));

    await expect(fetchDevicesOnce('', signal)).resolves.toEqual({
      kind: 'ok',
      value: [AudioDevice.fromApiData(apiDevice)],
    });
  });

  it('calls the list route without cache and with the abort signal when the query is empty', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    await fetchDevicesOnce('', signal);

    expect(fetchMock).toHaveBeenCalledWith('/api/audio-devices', { cache: 'no-store', signal });
  });

  it('calls the search route when a query is given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    await fetchDevicesOnce('mic & speaker', signal);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/audio-devices/search?query=mic+%26+speaker', { cache: 'no-store', signal });
  });

  it('returns notReady on 502 with code UPSTREAM_UNREACHABLE', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' }, 502)));

    await expect(fetchDevicesOnce('', signal)).resolves.toEqual({ kind: 'notReady' });
  });

  it('returns notReady on 504', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('<html>timeout</html>', { status: 504, statusText: 'Gateway Timeout' })));

    await expect(fetchDevicesOnce('', signal)).resolves.toEqual({ kind: 'notReady' });
  });

  it.each([
    { status: 404, statusText: 'Not Found' },
    { status: 500, statusText: 'Internal Server Error' },
    { status: 502, statusText: 'Bad Gateway' },
  ])('returns failed on $status from a running backend', async ({ status, statusText }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ title: 'Backend error' }), { status, statusText })));

    await expect(fetchDevicesOnce('', signal)).resolves.toEqual({
      kind: 'failed',
      status,
      message: `Failed to fetch devices: ${status} ${statusText}`,
    });
  });

  it('returns failed on 200 with a body that is not an array', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ devices: [] })));

    await expect(fetchDevicesOnce('mic', signal)).resolves.toEqual({
      kind: 'failed',
      status: 200,
      message: 'Unexpected search devices response shape: expected array',
    });
  });

  it('returns failed without status when the request gets no response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(fetchDevicesOnce('', signal)).resolves.toEqual({ kind: 'failed', message: 'Failed to fetch' });
  });
});

describe('loadDevices', () => {
  const DEVICES_URL = '/api/audio-devices';
  const STATUS_URL = '/api/codespaces/status';
  const START_URL = '/api/codespaces/start';
  const backendUnreachable = () => jsonResponse({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' }, 502);

  // Each route answers with its responses in order; the last one repeats.
  function stubRoutes(routes: Record<string, (() => Response)[]>) {
    const queues = Object.fromEntries(Object.entries(routes).map(([url, responses]) => [url, [...responses]]));
    const fetchMock = vi.fn(async (url: string) => {
      const queue = queues[url];
      if (!queue) throw new Error(`Unexpected URL ${url}`);
      return (queue.length > 1 ? queue.shift()! : queue[0])();
    });
    vi.stubGlobal('fetch', fetchMock);
    return { urls: () => fetchMock.mock.calls.map(([url]) => url) };
  }

  async function runLoad(signal = new AbortController().signal) {
    const onProgress = vi.fn<(progress: LoadProgress) => void>();
    const resultPromise = loadDevices('', onProgress, signal);
    await vi.runAllTimersAsync();
    return { result: await resultPromise, stages: onProgress.mock.calls.map(([p]) => p.stage) };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_API_HOSTED_ON', 'GITHUB');
    vi.stubEnv('NEXT_PUBLIC_API_GITHUB_URL', 'https://example-5027.app.github.dev/api');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the devices without asking for the Codespace state when the backend answers', async () => {
    const routes = stubRoutes({ [DEVICES_URL]: [() => jsonResponse([apiDevice])] });

    const { result, stages } = await runLoad();

    expect(result).toEqual({ kind: 'ok', value: [AudioDevice.fromApiData(apiDevice)] });
    expect(routes.urls()).toEqual([DEVICES_URL]);
    expect(stages).toEqual(['loading']);
  });

  it('wakes the Codespace when the backend is not reachable and returns the devices once it answers', async () => {
    const routes = stubRoutes({
      [DEVICES_URL]: [backendUnreachable, () => jsonResponse([apiDevice])],
      [STATUS_URL]: [() => jsonResponse({ state: 'Shutdown' }), () => jsonResponse({ state: 'Available' })],
      [START_URL]: [() => jsonResponse({ ok: true, state: 'Starting' })],
    });

    const { result, stages } = await runLoad();

    expect(result).toEqual({ kind: 'ok', value: [AudioDevice.fromApiData(apiDevice)] });
    expect(routes.urls()).toEqual([DEVICES_URL, STATUS_URL, START_URL, STATUS_URL, DEVICES_URL]);
    expect(stages).toEqual(['loading', 'starting', 'backendStarting']);
  });

  it('does not wake the Codespace when the backend answers with an error', async () => {
    const routes = stubRoutes({
      [DEVICES_URL]: [() => new Response('', { status: 404, statusText: 'Not Found' })],
    });

    const { result } = await runLoad();

    expect(result).toEqual({
      kind: 'failed',
      failure: { reason: 'backend', status: 404, message: 'Failed to fetch devices: 404 Not Found' },
    });
    expect(routes.urls()).toEqual([DEVICES_URL]);
  });

  it.each([
    { hostedOn: 'AZURE', githubUrl: 'https://example-5027.app.github.dev/api' },
    { hostedOn: 'GITHUB', githubUrl: 'http://localhost:5027/api' },
  ])('does not wake when the backend is not a GitHub Codespace ($hostedOn, $githubUrl)', async ({ hostedOn, githubUrl }) => {
    vi.stubEnv('NEXT_PUBLIC_API_HOSTED_ON', hostedOn);
    vi.stubEnv('NEXT_PUBLIC_API_GITHUB_URL', githubUrl);
    const routes = stubRoutes({ [DEVICES_URL]: [backendUnreachable] });

    const { result } = await runLoad();

    expect(result).toEqual({ kind: 'failed', failure: { reason: 'backendUnreachable' } });
    expect(routes.urls()).toEqual([DEVICES_URL]);
  });

  it('returns aborted and does not wake when aborted during the first attempt', async () => {
    const controller = new AbortController();
    const routes = stubRoutes({
      [DEVICES_URL]: [() => {
        controller.abort();
        return backendUnreachable();
      }],
    });

    const { result } = await runLoad(controller.signal);

    expect(result).toEqual({ kind: 'aborted' });
    expect(routes.urls()).toEqual([DEVICES_URL]);
  });
});
