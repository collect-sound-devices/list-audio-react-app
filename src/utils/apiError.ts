import { NextResponse } from 'next/server';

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
