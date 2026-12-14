import { NextResponse } from 'next/server';
import { startCodespace } from '@/src/server/codespaceCtrl';
import { codespaceCtrlError } from '@/src/utils/apiError';

export async function POST() {
  const result = await startCodespace();
  return result.kind === 'found'
    ? NextResponse.json({ ok: true, state: result.codespace.state })
    : codespaceCtrlError(result);
}
