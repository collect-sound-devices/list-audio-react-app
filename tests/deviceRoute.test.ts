import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE } from '@/src/app/api/audio-devices/[deviceKey]/route';

const repoServerUrl = 'http://repo-server.test/api';

function callDelete(deviceKey: string) {
  const request = new Request(`http://localhost/api/audio-devices/${deviceKey}`, { method: 'DELETE' });
  return DELETE(request, { params: Promise.resolve({ deviceKey }) });
}

describe('DELETE /api/audio-devices/[deviceKey]', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_HOSTED_ON', 'GITHUB');
    vi.stubEnv('NEXT_PUBLIC_API_GITHUB_URL', repoServerUrl);
  });

  it('returns 403 and does not call the server when deletion is not enabled', async () => {
    vi.stubEnv('ALLOW_DEVICE_DELETE', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await callDelete('device-1');

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'DELETE_DISABLED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { status: 204, body: null, contentType: undefined },
    { status: 404, body: JSON.stringify({ title: 'Not Found' }), contentType: 'application/json' },
  ])('passes server status $status through when deletion is enabled', async ({ status, body, contentType }) => {
    vi.stubEnv('ALLOW_DEVICE_DELETE', 'true');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(body, { status, headers: contentType ? { 'content-type': contentType } : undefined })
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await callDelete('device-1');

    expect(response.status).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${repoServerUrl}/AudioDevices/device-1`,
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('returns 502 when the server is not reachable', async () => {
    vi.stubEnv('ALLOW_DEVICE_DELETE', 'true');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    const response = await callDelete('device-1');

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' });
  });
});
