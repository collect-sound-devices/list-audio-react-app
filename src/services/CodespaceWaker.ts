import type {ApiErrorCode} from '@/src/utils/apiError';
import {CodespaceRouteResult, getCodespaceStatus, requestCodespaceStart} from './codespaceClient';

// Result of one attempt to use the backend; notReady: the backend is not reachable, so waking the Codespace may help.
export type ProbeResult<T> =
    | { kind: 'ok'; value: T }
    | { kind: 'notReady' }
    // No status: the request got no response.
    | { kind: 'failed'; status?: number; message: string };

// What the waker does in a Codespace state: wait, send start, probe the backend, or give up.
export type CodespaceStateClass = 'shuttingDown' | 'needsStart' | 'starting' | 'available' | 'terminal';

export type WakeStage = 'shuttingDown' | 'starting' | 'backendStarting';

export interface WakeProgress {
    stage: WakeStage;
    startedAt: number;
    // The current stage takes longer than usual.
    slow: boolean;
}

export type WakeFailure =
    // The status or start route failed.
    | { reason: 'codespaceRoute'; status?: number; code?: ApiErrorCode; message: string }
    | { reason: 'terminalState'; state: string }
    | { reason: 'backend'; status?: number; message: string }
    | { reason: 'timeout' };

export type WakeResult<T> =
    | { kind: 'ok'; value: T }
    | { kind: 'failed'; failure: WakeFailure }
    | { kind: 'aborted' };

const MINUTE_MS = 60_000;
// Each poll asks codespace-ctrl, which asks GitHub; 5 s keeps that low and the UI current.
const POLL_INTERVAL_MS = 5_000;
// Measured: ShuttingDown → Shutdown takes up to ≈ 15 min, then the start ≈ 1 min; 22 min leaves a margin for both.
const TOTAL_BUDGET_MS = 22 * MINUTE_MS;
// Measured start ≈ 1 min, with a margin of ×3; counted from the first state after ShuttingDown.
const START_BUDGET_MS = 3 * MINUTE_MS;
const SHUTDOWN_SLOW_MS = 15 * MINUTE_MS;
const START_SLOW_MS = 2 * MINUTE_MS;
// A 502 from the status route can be transient (codespace-ctrl or GitHub); other errors do not pass by waiting.
const MAX_CONSECUTIVE_BAD_GATEWAYS = 3;

// States as in the `state` enum of the GitHub REST API for Codespaces.
export function classifyCodespaceState(state: string): CodespaceStateClass {
    switch (state) {
        case 'ShuttingDown':
            return 'shuttingDown';
        case 'Shutdown':
            return 'needsStart';
        case 'Starting':
        case 'Queued':
        case 'Provisioning':
        case 'Created':
        case 'Awaiting':
        case 'Updating':
        case 'Rebuilding':
            return 'starting';
        case 'Available':
            return 'available';
        default:
            // Unknown, Unavailable, Deleted, Moved, Archived, Failed, Exporting and unknown values:
            // waiting does not help.
            return 'terminal';
    }
}

// Polls the Codespace state, sends start once (never while ShuttingDown) and probes the backend once Available.
export async function wakeCodespace<T>(
    probe: (signal: AbortSignal) => Promise<ProbeResult<T>>,
    onProgress: (progress: WakeProgress) => void,
    signal: AbortSignal,
): Promise<WakeResult<T>> {
    const startedAt = Date.now();
    let startPhaseAt: number | undefined;
    let startRequested = false;
    let badGateways = 0;

    while (!signal.aborted) {
        const status = await getCodespaceStatus(signal);
        if (signal.aborted) break;

        if (!status.ok) {
            if (status.status !== 502 || ++badGateways >= MAX_CONSECUTIVE_BAD_GATEWAYS) {
                return failed(routeFailure(status));
            }
        } else {
            badGateways = 0;
            const stateClass = classifyCodespaceState(status.state);
            if (stateClass === 'terminal') return failed({reason: 'terminalState', state: status.state});
            if (stateClass !== 'shuttingDown') startPhaseAt ??= Date.now();

            onProgress(progressFor(stateClass, startedAt, startPhaseAt));
            if (signal.aborted) break;

            if (stateClass === 'needsStart' && !startRequested) {
                startRequested = true;
                const start = await requestCodespaceStart(signal);
                if (signal.aborted) break;
                if (!start.ok) return failed(routeFailure(start));
            }

            if (stateClass === 'available') {
                const result = await probe(signal);
                if (signal.aborted) break;
                if (result.kind === 'ok') return result;
                if (result.kind === 'failed') {
                    return failed({reason: 'backend', status: result.status, message: result.message});
                }
            }
        }

        const now = Date.now();
        if (now - startedAt >= TOTAL_BUDGET_MS
            || (startPhaseAt !== undefined && now - startPhaseAt >= START_BUDGET_MS)) {
            return failed({reason: 'timeout'});
        }
        await sleep(POLL_INTERVAL_MS, signal);
    }

    return {kind: 'aborted'};
}

function failed<T>(failure: WakeFailure): WakeResult<T> {
    return {kind: 'failed', failure};
}

function routeFailure(result: Extract<CodespaceRouteResult, { ok: false }>): WakeFailure {
    return {reason: 'codespaceRoute', status: result.status, code: result.code, message: result.message};
}

function progressFor(
    stateClass: Exclude<CodespaceStateClass, 'terminal'>,
    startedAt: number,
    startPhaseAt: number | undefined,
): WakeProgress {
    const now = Date.now();
    if (stateClass === 'shuttingDown') {
        return {stage: 'shuttingDown', startedAt, slow: now - startedAt >= SHUTDOWN_SLOW_MS};
    }
    return {
        stage: stateClass === 'available' ? 'backendStarting' : 'starting',
        startedAt,
        slow: now - (startPhaseAt ?? now) >= START_SLOW_MS,
    };
}

// Resolves after `ms`, or at once when the signal aborts.
function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise(resolve => {
        const done = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', done);
            resolve();
        };
        const timer = setTimeout(done, ms);
        signal.addEventListener('abort', done, {once: true});
    });
}
