import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getDevices } from '@/src/app/api/audio-devices/route';
import { GET as searchDevices } from '@/src/app/api/audio-devices/search/route';
import { GET as getVersion } from '@/src/app/api/info/version/route';

describe('read routes: common error response', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_HOSTED_ON', 'GITHUB');
    vi.stubEnv('NEXT_PUBLIC_API_GITHUB_URL', 'http://repo-server.test/api');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
  });

  it.each([
    { route: 'GET /api/audio-devices', call: () => getDevices() },
    { route: 'GET /api/audio-devices/search', call: () => searchDevices(new Request('http://localhost/api/audio-devices/search?query=mic')) },
    { route: 'GET /api/info/version', call: () => getVersion() },
  ])('$route returns 502 with code UPSTREAM_UNREACHABLE when the server is not reachable', async ({ call }) => {
    const response = await call();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' });
  });
});
