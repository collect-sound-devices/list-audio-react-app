import type { ApiErrorCode } from '@/src/utils/apiError';

export type CodespaceRouteResult =
    | { ok: true; state: string }
    // No status: the request got no response (network error or abort).
    | { ok: false; status?: number; code?: ApiErrorCode; message: string };

export function getCodespaceStatus(signal: AbortSignal): Promise<CodespaceRouteResult> {
    return callCodespaceRoute('/api/codespaces/status', 'GET', signal);
}

export function requestCodespaceStart(signal: AbortSignal): Promise<CodespaceRouteResult> {
    return callCodespaceRoute('/api/codespaces/start', 'POST', signal);
}

async function callCodespaceRoute(url: string, method: 'GET' | 'POST', signal: AbortSignal): Promise<CodespaceRouteResult> {
    let response: Response;
    try {
        response = await fetch(url, { method, cache: 'no-store', signal });
    } catch (error: unknown) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }

    const payload = await response.json().catch(() => null) as { state?: unknown; error?: unknown; code?: unknown } | null;

    if (response.ok) {
        return typeof payload?.state === 'string'
            ? { ok: true, state: payload.state }
            : { ok: false, status: response.status, message: 'Invalid response: no Codespace state.' };
    }

    return {
        ok: false,
        status: response.status,
        // Set by this app's own route handlers via apiError().
        ...(typeof payload?.code === 'string' && { code: payload.code as ApiErrorCode }),
        message: typeof payload?.error === 'string'
            ? payload.error
            : response.statusText || `HTTP ${response.status}`,
    };
}
