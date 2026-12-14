const CODESPACE_CTRL_URL = 'https://codespace-ctrl.vercel.app/api/codespaces';
// codespace-ctrl matches this against the Codespace name and display name.
const CODESPACE_QUERY = 'CodeSpaceMain';
// Covers a cold start of codespace-ctrl on Vercel plus its GitHub calls; a hanging request must not block the wake.
const REQUEST_TIMEOUT_MS = 15_000;
const INVALID_RESPONSE = 'codespace-ctrl returned an invalid response.';

export interface CodespaceSummary {
    name: string;
    displayName: string;
    state: string;
    webUrl?: string;
}

export type CodespaceCtrlResult =
    | { kind: 'found'; codespace: CodespaceSummary }
    | { kind: 'notFound' }
    // Secret missing or rejected, or codespace-ctrl misconfigured.
    | { kind: 'configError'; message: string }
    | { kind: 'githubFailed'; message: string }
    // codespace-ctrl not reachable or its response unusable.
    | { kind: 'ctrlUnavailable'; message: string };

type CodespaceCtrlAction = 'search' | 'start';

export function getCodespace(): Promise<CodespaceCtrlResult> {
    return callCodespaceCtrl('search');
}

export function startCodespace(): Promise<CodespaceCtrlResult> {
    return callCodespaceCtrl('start');
}

async function callCodespaceCtrl(action: CodespaceCtrlAction): Promise<CodespaceCtrlResult> {
    const key = process.env.CODESPACE_CTRL_SECRET;
    if (!key) {
        return { kind: 'configError', message: 'Missing CODESPACE_CTRL_SECRET' };
    }

    let response: Response;
    try {
        response = await fetch(`${CODESPACE_CTRL_URL}/${action}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, query: CODESPACE_QUERY }),
            cache: 'no-store',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
    } catch (error: unknown) {
        return { kind: 'ctrlUnavailable', message: error instanceof Error ? error.message : String(error) };
    }

    const payload = await response.json().catch(() => null) as { codespace?: unknown; error?: unknown } | null;

    if (response.ok) {
        if (payload === null) return { kind: 'ctrlUnavailable', message: INVALID_RESPONSE };
        if (payload.codespace === undefined) return { kind: 'notFound' };
        return isCodespaceSummary(payload.codespace)
            ? { kind: 'found', codespace: payload.codespace }
            : { kind: 'ctrlUnavailable', message: INVALID_RESPONSE };
    }

    const message = typeof payload?.error === 'string'
        ? payload.error
        : `codespace-ctrl answered HTTP ${response.status}.`;

    // Statuses as documented in the codespace-ctrl README ("API Contract").
    if (response.status === 502) return { kind: 'githubFailed', message };
    if ([400, 401, 403, 500].includes(response.status)) return { kind: 'configError', message };
    return { kind: 'ctrlUnavailable', message };
}

function isCodespaceSummary(value: unknown): value is CodespaceSummary {
    if (typeof value !== 'object' || value === null) return false;
    const codespace = value as Record<string, unknown>;
    return typeof codespace.name === 'string'
        && typeof codespace.displayName === 'string'
        && typeof codespace.state === 'string'
        && (codespace.webUrl === undefined || typeof codespace.webUrl === 'string');
}
