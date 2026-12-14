import { NextResponse } from 'next/server';
import type { CodespaceCtrlResult } from '@/src/server/codespaceCtrl';

export type ApiErrorCode =
  | 'DELETE_DISABLED'
  | 'UPSTREAM_UNREACHABLE'
  | 'CODESPACE_NOT_FOUND'
  | 'GITHUB_REQUEST_FAILED'
  | 'INTERNAL_ERROR';

// Common error body of all API route handlers.
export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
}

export function apiError(status: number, code: ApiErrorCode, error: string): NextResponse<ApiErrorBody> {
  return NextResponse.json({ error, code }, { status });
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function upstreamUnreachable(error: unknown, fallback: string): NextResponse<ApiErrorBody> {
  return apiError(502, 'UPSTREAM_UNREACHABLE', errorMessage(error, fallback));
}

export function codespaceCtrlError(
  result: Exclude<CodespaceCtrlResult, { kind: 'found' }>,
): NextResponse<ApiErrorBody> {
  switch (result.kind) {
    case 'notFound':
      return apiError(404, 'CODESPACE_NOT_FOUND', 'Codespace not found.');
    case 'configError':
      return apiError(500, 'INTERNAL_ERROR', result.message);
    case 'githubFailed':
      return apiError(502, 'GITHUB_REQUEST_FAILED', result.message);
    case 'ctrlUnavailable':
      return apiError(502, 'UPSTREAM_UNREACHABLE', result.message);
  }
}
