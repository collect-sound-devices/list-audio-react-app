import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioDeviceFetchService } from '@/src/services/AudioDeviceFetchService';
import { startCodespace } from '@/src/services/startCodespace';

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
