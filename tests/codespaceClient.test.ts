import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCodespaceStatus, requestCodespaceStart } from '@/src/services/codespaceClient';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('codespaceClient', () => {
  let signal: AbortSignal;

  beforeEach(() => {
    signal = new AbortController().signal;
  });

  it('getCodespaceStatus calls only GET /api/codespaces/status without cache and with the abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ state: 'Shutdown' }));
    vi.stubGlobal('fetch', fetchMock);

    await getCodespaceStatus(signal);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/codespaces/status', { method: 'GET', cache: 'no-store', signal });
  });

  it('requestCodespaceStart calls only POST /api/codespaces/start with the abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, state: 'Starting' }));
    vi.stubGlobal('fetch', fetchMock);

    await requestCodespaceStart(signal);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/codespaces/start', { method: 'POST', cache: 'no-store', signal });
  });

  it.each([
    { name: 'getCodespaceStatus', call: getCodespaceStatus, body: { state: 'ShuttingDown' } },
    { name: 'requestCodespaceStart', call: requestCodespaceStart, body: { ok: true, state: 'ShuttingDown' } },
  ])('$name returns the state on 200', async ({ call, body }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body)));

    await expect(call(signal)).resolves.toEqual({ ok: true, state: 'ShuttingDown' });
  });

  it.each([
    { status: 404, code: 'CODESPACE_NOT_FOUND', error: 'Codespace not found.' },
    { status: 500, code: 'INTERNAL_ERROR', error: 'Secret key is invalid.' },
    { status: 502, code: 'GITHUB_REQUEST_FAILED', error: 'GitHub Codespaces request failed with 409.' },
    { status: 502, code: 'UPSTREAM_UNREACHABLE', error: 'fetch failed' },
  ])('returns status, code and message from the error body ($status $code)', async ({ status, code, error }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error, code }, status)));

    await expect(requestCodespaceStart(signal)).resolves.toEqual({ ok: false, status, code, message: error });
  });

  it('returns the HTTP status without code when the error body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('<html lang="en">timeout</html>', { status: 504, statusText: 'Gateway Timeout' })));

    await expect(getCodespaceStatus(signal)).resolves.toEqual({
      ok: false,
      status: 504,
      message: 'Gateway Timeout',
    });
  });

  it('returns an error with the HTTP status when a success body has no state', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ok: true })));

    await expect(getCodespaceStatus(signal)).resolves.toEqual({
      ok: false,
      status: 200,
      message: 'Invalid response: no Codespace state.',
    });
  });

  it('returns an error without status when the request fails without a response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(getCodespaceStatus(signal)).resolves.toEqual({ ok: false, message: 'Failed to fetch' });
  });
});
