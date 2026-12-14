import {AudioDevice} from '../types/AudioDevice';
import {ApiAudioDevice} from '../types/ApiAudioDevice';
import {ProbeResult, wakeCodespace, WakeFailure, WakeStage} from './CodespaceWaker';

export const internalRouteBaseUrl = '/api/audio-devices';

// One attempt to load the devices; tells a backend that is not reachable from one that answers with an error.
export async function fetchDevicesOnce(query: string, signal: AbortSignal): Promise<ProbeResult<AudioDevice[]>> {
    const [url, context] = query
        ? [`${internalRouteBaseUrl}/search?${new URLSearchParams({query})}`, 'search devices']
        : [internalRouteBaseUrl, 'fetch devices'];

    let response: Response;
    try {
        response = await fetch(url, {cache: 'no-store', signal});
    } catch (error: unknown) {
        return {kind: 'failed', message: error instanceof Error ? error.message : String(error)};
    }

    if (!response.ok) {
        return await isBackendNotReady(response)
            ? {kind: 'notReady'}
            : {kind: 'failed', status: response.status, message: `Failed to ${context}: ${response.status} ${response.statusText}`};
    }

    const data: unknown = await response.json().catch(() => null);
    return Array.isArray(data)
        ? {kind: 'ok', value: (data as ApiAudioDevice[]).map(AudioDevice.fromApiData)}
        : {kind: 'failed', status: response.status, message: `Unexpected ${context} response shape: expected array`};
}

async function isBackendNotReady(response: Response): Promise<boolean> {
    // 504: the platform gave up waiting for the backend.
    if (response.status === 504) return true;
    if (response.status !== 502) return false;
    // The own proxy routes answer 502 UPSTREAM_UNREACHABLE when they cannot reach the backend.
    const payload = await response.json().catch(() => null) as { code?: unknown } | null;
    return payload?.code === 'UPSTREAM_UNREACHABLE';
}

export type LoadStage = 'loading' | WakeStage;

export interface LoadProgress {
    stage: LoadStage;
    startedAt: number;
    // The current stage takes longer than usual.
    slow: boolean;
}

export type LoadFailure =
    | WakeFailure
    // The backend is not reachable and is not a Codespace this app can wake.
    | { reason: 'backendUnreachable' };

export type LoadResult =
    | { kind: 'ok'; value: AudioDevice[] }
    | { kind: 'failed'; failure: LoadFailure }
    | { kind: 'aborted' };

// Loads the devices; wakes the Codespace only when the backend is not reachable and runs in a Codespace.
export async function loadDevices(
    query: string,
    onProgress: (progress: LoadProgress) => void,
    signal: AbortSignal,
): Promise<LoadResult> {
    onProgress({stage: 'loading', startedAt: Date.now(), slow: false});
    const first = await fetchDevicesOnce(query, signal);
    if (signal.aborted) return {kind: 'aborted'};
    if (first.kind === 'ok') return first;
    if (first.kind === 'failed') {
        return {kind: 'failed', failure: {reason: 'backend', status: first.status, message: first.message}};
    }

    if (!isCodespaceBackend()) return {kind: 'failed', failure: {reason: 'backendUnreachable'}};
    return wakeCodespace(probeSignal => fetchDevicesOnce(query, probeSignal), onProgress, signal);
}

// A Codespace backend is reached through a forwarded port on *.app.github.dev.
function isCodespaceBackend(): boolean {
    const isAzureTarget = process.env.NEXT_PUBLIC_API_HOSTED_ON === 'AZURE';
    const githubApiUrl = process.env.NEXT_PUBLIC_API_GITHUB_URL ?? '';

    return !isAzureTarget && githubApiUrl.includes('.github.');
}
