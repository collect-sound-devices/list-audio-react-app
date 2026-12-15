import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCodespace, startCodespace } from '@/src/server/codespaceCtrl';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const codespace = { name: 'cs-name', displayName: 'CodeSpaceMain', state: 'Shutdown', webUrl: 'https://cs.test' };

describe('codespace-ctrl client', () => {
  beforeEach(() => {
    vi.stubEnv('CODESPACE_CTRL_SECRET', 'test-secret');
  });

  it.each([
    { action: 'search', call: getCodespace },
    { action: 'start', call: startCodespace },
  ])('$action sends a POST with key and query to codespace-ctrl', async ({ action, call }) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ found: false }));
    vi.stubGlobal('fetch', fetchMock);

    await call();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://codespace-ctrl.vercel.app/api/codespaces/${action}`);
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ key: 'test-secret', query: 'CodeSpaceMain' });
  });

  it.each([
    { action: 'search', call: getCodespace, body: { found: true, codespace } },
    { action: 'start', call: startCodespace, body: { started: true, codespace } },
  ])('$action returns found with the Codespace when codespace-ctrl finds it', async ({ call, body }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body)));

    await expect(call()).resolves.toEqual({ kind: 'found', codespace });
  });

  it.each([
    { action: 'search', call: getCodespace, body: { found: false } },
    { action: 'start', call: startCodespace, body: { started: false, found: false } },
  ])('$action returns notFound when codespace-ctrl does not find the Codespace', async ({ call, body }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body)));

    await expect(call()).resolves.toEqual({ kind: 'notFound' });
  });

  it.each([400, 401, 403, 500])('returns configError with the codespace-ctrl message on HTTP %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'Secret key is invalid.' }, status)));

    await expect(startCodespace()).resolves.toEqual({ kind: 'configError', message: 'Secret key is invalid.' });
  });

  it('returns githubFailed with the codespace-ctrl message on HTTP 502', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ error: 'GitHub Codespaces request failed with 409.' }, 502)));

    await expect(startCodespace()).resolves.toEqual({
      kind: 'githubFailed',
      message: 'GitHub Codespaces request failed with 409.',
    });
  });

  it('falls back to the HTTP status when an error response has no message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));

    await expect(startCodespace()).resolves.toEqual({
      kind: 'githubFailed',
      message: 'codespace-ctrl answered HTTP 502.',
    });
  });

  it.each([404, 503, 504])('returns ctrlUnavailable on HTTP %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status })));

    await expect(getCodespace()).resolves.toEqual({
      kind: 'ctrlUnavailable',
      message: `codespace-ctrl answered HTTP ${status}.`,
    });
  });

  it('returns ctrlUnavailable when codespace-ctrl cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(getCodespace()).resolves.toEqual({ kind: 'ctrlUnavailable', message: 'fetch failed' });
  });

  it('returns ctrlUnavailable when a success response is not valid JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html lang="en"></html>', { status: 200 })));

    await expect(getCodespace()).resolves.toEqual({
      kind: 'ctrlUnavailable',
      message: 'codespace-ctrl returned an invalid response.',
    });
  });

  it('returns ctrlUnavailable when a success response has an invalid Codespace', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ found: true, codespace: { name: 'cs-name' } })));

    await expect(getCodespace()).resolves.toEqual({
      kind: 'ctrlUnavailable',
      message: 'codespace-ctrl returned an invalid response.',
    });
  });

  it('returns configError and does not call codespace-ctrl when the secret is missing', async () => {
    vi.stubEnv('CODESPACE_CTRL_SECRET', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(startCodespace()).resolves.toEqual({
      kind: 'configError',
      message: 'Missing CODESPACE_CTRL_SECRET',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
