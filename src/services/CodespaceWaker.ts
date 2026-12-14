// Result of one attempt to use the backend; notReady: the backend is not reachable, so waking the Codespace may help.
export type ProbeResult<T> =
    | { kind: 'ok'; value: T }
    | { kind: 'notReady' }
    // No status: the request got no response.
    | { kind: 'failed'; status?: number; message: string };

// What the waker does in a Codespace state: wait, send start, probe the backend, or give up.
export type CodespaceStateClass = 'shuttingDown' | 'needsStart' | 'starting' | 'available' | 'terminal';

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
