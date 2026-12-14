import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/src/app/api/codespaces/start/route';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('POST /api/codespaces/start', () => {
  beforeEach(() => {
    vi.stubEnv('CODESPACE_CTRL_SECRET', 'test-secret');
  });

  it('requests the start from codespace-ctrl and returns 200 with the Codespace state', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      started: true,
      codespace: { name: 'cs-name', displayName: 'CodeSpaceMain', state: 'Starting' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, state: 'Starting' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://codespace-ctrl.vercel.app/api/codespaces/start');
  });

  it('returns 404 with code CODESPACE_NOT_FOUND when the Codespace does not exist', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ started: false, found: false })));

    const response = await POST();

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'CODESPACE_NOT_FOUND' });
  });

  it('returns 502 with code GITHUB_REQUEST_FAILED when GitHub rejects the request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ error: 'GitHub Codespaces request failed with 409.' }, 502)));

    const response = await POST();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: 'GitHub Codespaces request failed with 409.',
      code: 'GITHUB_REQUEST_FAILED',
    });
  });

  it('returns 500 with code INTERNAL_ERROR when codespace-ctrl rejects the secret', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'Secret key is invalid.' }, 403)));

    const response = await POST();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Secret key is invalid.', code: 'INTERNAL_ERROR' });
  });

  it('returns 500 with code INTERNAL_ERROR and does not call codespace-ctrl when the secret is missing', async () => {
    vi.stubEnv('CODESPACE_CTRL_SECRET', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST();

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 502 with code UPSTREAM_UNREACHABLE when codespace-ctrl cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    const response = await POST();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'fetch failed', code: 'UPSTREAM_UNREACHABLE' });
  });
});
