import { describe, expect, it, vi } from 'vitest';
import { POST } from '@/src/app/api/codespaces/start/route';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('POST /api/codespaces/start: common error response', () => {
  it('returns 404 with code CODESPACE_NOT_FOUND when the Codespace does not exist', async () => {
    vi.stubEnv('GITHUB_PAT', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ codespaces: [] })));

    const response = await POST();

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'CODESPACE_NOT_FOUND' });
  });

  it('returns 502 with code GITHUB_REQUEST_FAILED when GitHub rejects the request', async () => {
    vi.stubEnv('GITHUB_PAT', 'test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message: 'Bad credentials' }, 401)));

    const response = await POST();

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: 'GITHUB_REQUEST_FAILED' });
  });

  it('returns 500 with code INTERNAL_ERROR and does not call GitHub when GITHUB_PAT is missing', async () => {
    vi.stubEnv('GITHUB_PAT', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await POST();

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
