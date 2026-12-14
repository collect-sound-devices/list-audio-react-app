import {AudioDevice} from '../types/AudioDevice';
import {ApiAudioDevice} from '../types/ApiAudioDevice';
import {startCodespace} from './startCodespace';
import {ProbeResult, wakeCodespace, WakeFailure, WakeStage} from './CodespaceWaker';

export interface FetchProgress {
    progress: number;
    error: string | null;
}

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

export class AudioDeviceFetchService {
    private readonly retryCount = 32;
    private readonly pauseDuration = 2000;
    private codespaceStartRequested = false;

    constructor(
        private readonly onProgress: (progress: FetchProgress) => void,
        private readonly translateError: (key: string) => string
    ) {}

    private calculateProgress(attempt: number): number {
        return (attempt + 1) * 100 / this.retryCount;
    }

    private async delay(): Promise<void> {
        await new Promise(resolve => setTimeout(resolve, this.pauseDuration));
    }

    // Minimal shared helper to fetch, check status, parse JSON and ensure it's an array
    private async fetchDevicesFromUrl(url: string, context: string): Promise<ApiAudioDevice[]> {
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`Failed to ${context}: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(`Unexpected ${context} response shape: expected array`);
        }

        return data as ApiAudioDevice[];
    }

    private async fetchDevices(): Promise<ApiAudioDevice[]> {
        return this.fetchDevicesFromUrl(internalRouteBaseUrl, 'fetch devices');
    }

    private async searchDevices(query: string): Promise<ApiAudioDevice[]> {
        const params = new URLSearchParams();
        params.append('query', query);
        return this.fetchDevicesFromUrl(`${internalRouteBaseUrl}/search?${params}`, 'search devices');
    }

    private async fetchWithCodespaceRetry(fetchApiDevices: () => Promise<ApiAudioDevice[]>): Promise<AudioDevice[]> {
        let attempts = 0;

        while (attempts < this.retryCount) {
            try {
                const apiDevices = await fetchApiDevices();
                const audioDevices = apiDevices.map(AudioDevice.fromApiData);

                this.onProgress({progress: 100, error: null});
                return audioDevices;
            } catch (err) {
                if (!isCodespaceBackend()) {
                    console.info('Codespace retry is disabled for the current API target.');
                    this.handleFetchErrorNoAttempts(err);
                    return [];
                }
                if (++attempts === this.retryCount) {
                    this.handleFetchErrorAttemptsExhausted(err);
                    return [];
                }
                await this.handleFetchErrorAsStartingCodespaceAsync(err, attempts);
            }
        }

        return [];
    }

    private handleFetchErrorNoAttempts(err: unknown): void {
        console.error('Device fetch error:', err);
        this.onProgress({
            progress: 100,
            error: this.translateError('audioDevicesFetchErrorNoAttempts')
        });
    }

    private handleFetchErrorAttemptsExhausted(err: unknown): void {
        console.error('Device fetch error (start-codespace-attempts exhausted):', err);
        this.onProgress({
            progress: 100,
            error: this.translateError('audioDevicesFetchErrorStartAttemptsExhausted')
        });
    }

    private async handleFetchErrorAsStartingCodespaceAsync(err: unknown, attempt: number): Promise<void> {
        console.log(`Device fetch error (attempt ${attempt + 1}):`, err);
        this.onProgress({
            progress: this.calculateProgress(attempt),
            error: this.translateError('audioDevicesFetchErrorStaringCodespace')
        });

        if (!this.codespaceStartRequested) {
            this.codespaceStartRequested = true;
            const result = await startCodespace();
            if (!result.ok) {
                console.info(`Codespace start request did not complete: ${result.status ?? 'no status'} ${result.message ?? ''}`);
            }
        }

        await this.delay();
    }

    async fetchAudioDevices(): Promise<AudioDevice[]> {
        return this.fetchWithCodespaceRetry(() => this.fetchDevices());
    }

    async searchAudioDevices(query: string): Promise<AudioDevice[]> {
        return this.fetchWithCodespaceRetry(() => this.searchDevices(query));
    }

}
