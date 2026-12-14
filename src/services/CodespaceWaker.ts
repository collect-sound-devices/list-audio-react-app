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
