import type en from '@/src/locales/en.json';
import type { LoadFailure, LoadStage } from '@/src/services/AudioDeviceFetchService';

type TextKey = keyof typeof en;

export interface LoadText {
    key: TextKey;
    params?: Record<string, string | number>;
}

export function loadStageTextKey(stage: LoadStage): TextKey {
    switch (stage) {
        case 'loading':
            return 'loadStageLoading';
        case 'shuttingDown':
            return 'loadStageShuttingDown';
        case 'starting':
            return 'loadStageStarting';
        case 'backendStarting':
            return 'loadStageBackendStarting';
    }
}

export function loadErrorText(failure: LoadFailure): LoadText {
    switch (failure.reason) {
        case 'codespaceRoute':
            // No status: the request got no response.
            if (failure.status === undefined) return { key: 'loadErrorNoConnection' };
            switch (failure.code) {
                case 'CODESPACE_NOT_FOUND':
                    return { key: 'loadErrorCodespaceNotFound' };
                case 'INTERNAL_ERROR':
                    return { key: 'loadErrorNotConfigured' };
                case 'GITHUB_REQUEST_FAILED':
                    return { key: 'loadErrorGithub' };
                default:
                    return { key: 'loadErrorStartServiceUnreachable' };
            }
        case 'terminalState':
            return { key: 'loadErrorUnusableState', params: { state: failure.state } };
        case 'timeout':
            return { key: 'loadErrorTimeout' };
        case 'backend':
            return failure.status === undefined
                ? { key: 'loadErrorNoConnection' }
                : { key: 'loadErrorBackend', params: { status: failure.status } };
        case 'backendUnreachable':
            return { key: 'loadErrorBackendUnreachable' };
    }
}
